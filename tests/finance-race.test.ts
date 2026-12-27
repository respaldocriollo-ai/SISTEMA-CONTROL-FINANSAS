import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {Worker} from "node:worker_threads";
import {fixture} from "./planning-fixture.ts";

const insert=`INSERT INTO finance_events(family_id,book_id,id,contract_id,sequence,currency,operation,
  effective_date,local_today,recorded_at,actor_id,idempotency_key,fingerprint,principal_minor,
  interest_minor,fee_minor,cash_account_id,method,obligation_id,obligation_revision)
  VALUES('home','one',?,'loan',?,'USD',?,'2025-02-01','2025-02-01',1738411200000,
    ?,?,?,?,0,0,'cash','transfer',?,?)`;

// Two actual connections, each running on its own thread. Both actors read the
// same revision before either is allowed to write. SQLite serializes the INSERTs.
const participant=`
  import {parentPort,workerData} from "node:worker_threads";
  import {DatabaseSync} from "node:sqlite";
  const {filename,shared,values,insert,allocated}=workerData;
  const gate=new Int32Array(shared);
  const conn=new DatabaseSync(filename,{timeout:5000});
  let result;
  try{
    const snapshot=conn.prepare("SELECT MAX(sequence) AS seq FROM finance_events").get();
    const revision=allocated?conn.prepare("SELECT revision FROM obligation_status").get().revision:null;
    const statement=conn.prepare(insert);
    values[1]=snapshot.seq+1;
    values[8]=revision;
    if(Atomics.add(gate,0,1)===0){
      if(Atomics.wait(gate,0,1,15000)==="timed-out") throw Error("race barrier timeout");
    }else Atomics.notify(gate,0);
    try{
      statement.run(...values);
      result={id:values[0],ok:true};
    }catch(error){
      result={id:values[0],ok:false,message:error.message};
    }
  }finally{conn.close()}
  parentPort.postMessage(result);
`;
type Outcome={id:string;ok:boolean;message?:string};
async function race(allocated:boolean){
  const dir=mkdtempSync(join(tmpdir(),"finansas-race-"));
  const filename=join(dir,"ledger.db");
  const {sql}=await fixture();
  let db:DatabaseSync|undefined;
  const workers:Worker[]=[];
  try{
    sql.exec(`UPDATE family_memberships SET role='administrator' WHERE user_id='b';
      INSERT INTO finance_contracts VALUES
        ('home','one','loan','borrowed','Equipment','Bank','USD','2024-01-01',100000,NULL,NULL,NULL,'a',1,'loanKey','digest');`);
    sql.prepare(insert).run("draw",1,"disbursement","a","draw","d".repeat(64),100000,null,null);
    if(allocated) sql.exec(`
      INSERT INTO obligations VALUES('home','one','due','payable','loan','Bank',100000,'2025-02-01','','a',1,'due');
      INSERT INTO finance_schedule_links VALUES('home','one','due','loan');`);
    sql.prepare("VACUUM INTO ?").run(filename);
    db=new DatabaseSync(filename,{timeout:5000});
    db.exec("PRAGMA journal_mode=WAL");
    const shared=new SharedArrayBuffer(4);
    const requests=["a","b"].map((actor,i)=>["p"+actor,2,"payment",actor,"key"+actor,actor.repeat(64),
      80000+i*10000,allocated?"due":null,allocated?1:null]);
    const replies=await Promise.all(requests.map(values=>new Promise<Outcome>((resolve,reject)=>{
      const worker=new Worker(new URL("data:text/javascript,"+encodeURIComponent(participant)),{
        workerData:{filename,shared,values,insert,allocated}});
      workers.push(worker);
      worker.once("message",resolve);
      worker.once("error",reject);
      worker.once("exit",code=>reject(new Error("Worker exited without a result: "+code)));
    })));
    assert.equal(replies.filter(r=>r.ok).length,1,JSON.stringify(replies));
    const winner=replies.findIndex(r=>r.ok);
    const loser=1-winner;
    assert.match(replies[loser].message!,allocated?/FINANCE_(SCHEDULE|SEQUENCE)_CONFLICT/:/FINANCE_SEQUENCE_CONFLICT/);
    const paid=Number(requests[winner][6]);
    const retry=[...requests[loser]];
    retry[1]=3;
    if(allocated) retry[8]=2;
    const write=db.prepare(insert);
    assert.throws(()=>write.run(...retry),allocated?/FINANCE_(OVERPAYMENT|SCHEDULE_EXCESS)/:/FINANCE_OVERPAYMENT/);
    const scalar=(query:string)=>db!.prepare(query).get()?.n;
    assert.equal(scalar("SELECT COUNT(*) n FROM finance_events"),2);
    assert.equal(scalar("SELECT COUNT(*) n FROM finance_postings"),4);
    assert.equal(scalar("SELECT COUNT(*) n FROM finance_event_balances"),2);
    assert.equal(scalar("SELECT balance_minor n FROM finance_event_balances WHERE sequence=2"),100000-paid);
    assert.equal(scalar("SELECT SUM(signed_minor) n FROM cash_lines_v2"),100000-paid);
    assert.equal(scalar("SELECT COUNT(*) n FROM finance_allocations"),allocated?1:0);
    if(allocated){
      assert.equal(scalar("SELECT paid_minor n FROM obligation_status"),paid);
      assert.equal(scalar("SELECT revision n FROM obligation_status"),2);
    }
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{
    await Promise.all(workers.map(w=>w.terminate()));
    db?.close();
    sql.close();
    rmSync(dir,{recursive:true,force:true});
  }
}
test("two independent writers cannot both repay the same borrowed principal",()=>race(false));
test("two independent writers cannot allocate incompatible payments to the same installment",()=>race(true));
