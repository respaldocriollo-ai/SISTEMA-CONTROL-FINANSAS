import {cardSchedule} from "../src/card-schedule.ts";
import {consolidationSummarySql} from "../src/consolidation.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import worker from "../src/worker.ts";

async function setup(kind="borrowed"){
  const {sql,call}=await fixture();
  const {body:{id}}=await call("finance/contracts","POST",{currency:"USD",kind,name:"Equipment",
    counterparty:"Bank",startDate:"2024-01-01",limitMinor:"100000",
    ...(kind==="card"?{cutDay:15,dueDay:30}:{})});
  const db=adapter(sql);
  async function send(body?:unknown,key="expense",actor="a",enabled=true,origin="https://app.test",book="one",query=""){
    const res=await worker.fetch(new Request("https://app.test/api/v1/books/"+book+"/finance/contracts/"+id+"/events?familyId=home"+query,
      {method:body?"POST":"GET",body:body?JSON.stringify(body):undefined,
        headers:{cookie:"__Host-finansas_session="+actor.repeat(64),origin,"content-type":"application/json","idempotency-key":key}}),
      {DB:db,...(enabled?{FINANCE_EVENTS_ENABLED:"true"}:{})});
    return {status:res.status,body:await res.json()};
  }
  return {sql,call,send,id};
}

const common={sequence:1,currency:"USD",effectiveDate:"2024-01-12",reason:"Historical event"};
const principal={...common,operation:"disbursement",cashId:"cash",method:"transfer",principalMinor:"100000"};
const payment={...common,operation:"payment",sequence:2,principalMinor:"10000",interestMinor:"1000",cashId:"cash",method:"deposit",interestId:"expense"};

test("finance event API is opt-in, validates business inputs and retries without a duplicate",async()=>{
  const {sql,send,call}=await setup();
  try{
    assert.equal((await send(principal,"p","a",false)).status,404);
    assert.equal((await send(principal,"p","x")).status,401);
    assert.equal((await send(principal,"p","b")).status,404);
    assert.equal((await send(principal,"p","a",true,"https://else.test")).status,403);
    assert.equal((await send(principal,"p","a",true,undefined,"two")).status,404);
    for(const invalid of [{principalMinor:100},{principalMinor:"0"},{currency:"MXN"},{effectiveDate:"2024-02-30"},
      {sequence:0},{postings:[]},{method:"card"},{operation:"refund"},{interestId:"expense"},{reason:""}]){
      assert.ok([400,422].includes((await send({...principal,...invalid},"p")).status));
    }
    const original=await send(principal,"p");
    assert.equal(original.status,201,JSON.stringify(original));
    assert.deepEqual(await send(principal,"p"),original);
    assert.equal((await send({...principal,reason:"Other"},"p")).status,409);
    const second=await send(payment,"q");
    assert.equal(second.status,201,JSON.stringify(second));
    assert.equal((await send()).body.events.length,2);
    assert.equal((await send(undefined,"","b")).body.events[0].interestMinor,"1000");
    const balance=()=>sql.prepare("SELECT SUM(delta_minor) n FROM finance_event_deltas").get()?.n;
    assert.equal(balance(),90000);
    assert.equal((await call("outlook")).body.ledgerMinor,"89000");
    const trial=await call("trial-balance?from=2024-01-01&to=2024-01-31");
    assert.equal(trial.body.totals.closingCreditMinor,"90000");
    assert.equal(trial.body.rows.find((r:{kind:string})=>r.kind==="liability").closingCreditMinor,"90000");
    assert.equal(sql.prepare("SELECT SUM(signed_minor) n FROM cash_lines_v2").get()?.n,89000);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()?.n,-1000);
    const period=["2024-01-01","2024-01-31"];
    const summary=sql.prepare(consolidationSummarySql).get("home","a",...period,...period);
    assert.equal(summary?.expenseMinor,"1000");
    assert.equal(summary?.incomeMinor,"0");
    const reverse={...common,sequence:3,reversalOf:second.body.id,reason:"Incorrect installment"};
    assert.equal((await send(reverse,"r")).status,201);
    assert.equal(balance(),100000);
    assert.equal((await send({...reverse,sequence:4},"r2")).status,409);
    assert.equal((await send({...payment,principalMinor:"100001",sequence:4},"over")).status,422);
  }finally{sql.close();}
});

test("card event records expense before settlement and rejects a refund beyond the purchase",async()=>{
  const {sql,send}=await setup("card");
  try{
    const charge=await send({...common,operation:"purchase",purchaseId:"expense",principalMinor:"6000"},"buy");
    assert.equal(charge.status,201,JSON.stringify(charge));
    const refund={...common,operation:"refund",sequence:2,purchaseId:"expense",principalMinor:"1200",purchaseEventId:charge.body.id};
    assert.equal((await send(refund,"refund")).status,201);
    const facts=await cardSchedule(adapter(sql),"home","one");
    assert.deepEqual(facts?.map((item:any)=>[item.day,item.amount]),[["2024-01-12","4800"]]);
    assert.equal((await send({...refund,sequence:3,principalMinor:"5000"},"excess")).status,422);
    assert.equal((await send({...common,operation:"payment",method:"transfer",sequence:3,principalMinor:"4800",
      effectiveDate:"2024-02-10",cashId:"cash"},"payment")).status,201);
    const statement=(await send(undefined,"read","a",true,undefined,"one","&from=2024-01-01&to=2024-02-29")).body;
    assert.equal(statement.increasesMinor,"6000");
    assert.equal(statement.decreasesMinor,"6000");
    assert.equal(statement.closingMinor,"0");
    assert.deepEqual(statement.lines.map((line:{cashMinor:string})=>line.cashMinor),["0","0","-4800"]);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2 WHERE effective_date<'2024-02-01'").get()?.n,-4800);
    assert.equal(sql.prepare("SELECT SUM(signed_minor) n FROM cash_lines_v2 WHERE effective_date>='2024-02-01'").get()?.n,-4800);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM result_lines_v2 WHERE effective_date>='2024-02-01'").get()?.n,0);
  }finally{sql.close();}
});

test("installment payments bind a current revision, survive retries and reverse into their original schedule",async()=>{
  const {sql,send,call,id}=await setup();
  try{
    const blank=(await send()).body;
    assert.deepEqual([blank.balanceMinor,blank.drawnMinor],["0","0"]);
    const due={kind:"loan",direction:"payable",contractId:id,currency:"USD",counterparty:"Bank",amountMinor:"11000",
      dueDate:"2024-02-01",breakdown:{principalMinor:"10000",interestMinor:"1000",feeMinor:"0"}};
    const dueId=(await call("obligations","POST",due)).body.id;
    assert.ok(dueId);
    const status=async()=> (await call("obligations")).body.obligations[0];
    assert.equal((await send(principal,"draw")).status,201);
    const part={...payment,principalMinor:"5000",interestMinor:"500",obligationId:dueId,obligationRevision:1};
    assert.equal((await send(payment,"none")).body.code,"FINANCE_SCHEDULE_REQUIRED");
    for(const patch of [{obligationId:""}, {obligationRevision:null},{obligationRevision:"1"},{obligationRevision:0},
        {obligationId:undefined},{obligationRevision:undefined},{operation:"disbursement"}]) {
      assert.equal((await send({...part,...patch},"bad")).status,400);
    }
    assert.equal((await send({...part,obligationId:"missing"},"w")).status,409);
    assert.equal((await send({...part,interestMinor:"1001"},"large")).status,422);
    const [first,repeated]=await Promise.all([send(part,"left"),send(part,"left")]);
    assert.equal(first.status,201,JSON.stringify(first));
    assert.deepEqual(first,repeated);
    assert.equal((await send({...part,obligationId:"other"},"left")).status,409);
    const partial=await status();
    assert.deepEqual([partial.paidMinor,partial.remainingMinor,partial.revision],["5500","5500",2]);
    assert.equal((await call("outlook")).body.payable.totalMinor,"5500");
    assert.equal(partial.payments[0].financeEventId,first.body.id);
    assert.equal((await send({...part,sequence:3},"stale")).body.code,"FINANCE_SCHEDULE_CONFLICT");
    const second=await send({...part,sequence:3,obligationRevision:2},"right");
    assert.equal(second.status,201,JSON.stringify(second));
    assert.equal((await status()).remainingMinor,"0");
    assert.equal((await call("outlook")).body.payable.totalMinor,"0");
    assert.equal((await call("obligations?state=open&contractId="+id)).body.obligations.length,0);
    const list=(await send()).body;
    assert.deepEqual([list.balanceMinor,list.drawnMinor],["90000","100000"]);
    assert.deepEqual(list.events.map((row:{obligationId:string;obligationRevision:number})=>
      [row.obligationId,row.obligationRevision]),[[dueId,2],[dueId,1],[null,null]]);
    const older=(await send(undefined,"","a",true,undefined,"one","&before=3")).body;
    assert.ok(!("balanceMinor" in older) && !("drawnMinor" in older));
    assert.equal(older.events.length,2);
    const undo={...common,sequence:4,reversalOf:first.body.id,reason:"Wrong amount"};
    assert.equal((await send({...undo,obligationId:dueId,obligationRevision:3},"manual")).status,400);
    const reversed=await send(undo,"reverse");
    assert.equal(reversed.status,201,JSON.stringify(reversed));
    assert.deepEqual(await send(undo,"reverse"),reversed);
    const reopened=await status();
    assert.deepEqual([reopened.paidMinor,reopened.remainingMinor,reopened.revision],["5500","5500",4]);
    assert.equal((await call("outlook")).body.payable.totalMinor,"5500");
    assert.equal(reopened.payments[2].amountMinor,"-5500");
    assert.equal(reopened.payments[2].reversalOf,first.body.id);
    assert.equal((await send()).body.events[0].obligationId,dueId);
    assert.equal((await send()).body.events[0].obligationRevision,3);
    assert.equal((await send({...part,sequence:5,obligationRevision:4},"again")).status,201);
    assert.equal((await status()).remainingMinor,"0");
    assert.equal(sql.prepare("SELECT SUM(amount_minor) n FROM finance_allocations").get()?.n,11000);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()?.n,-1000);
    assert.equal(sql.prepare("SELECT SUM(signed_minor) n FROM cash_lines_v2").get()?.n,89000);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n,0);
  }finally{sql.close();}
});

test("a credit card installment caps payments at the selected amount without recording its expense twice",async()=>{
  const {sql,send,call,id}=await setup("card");
  try {
    const due={kind:"card",direction:"payable",contractId:id,currency:"USD",counterparty:"Bank",amountMinor:"1500",
      dueDate:"2024-02-01",breakdown:{statementMinor:"6000",minimumMinor:"300"}};
    const obligationId=(await call("obligations","POST",due)).body.id;
    assert.ok(obligationId);
    assert.equal((await send({...common,operation:"purchase",purchaseId:"expense",principalMinor:"6000"},"buy")).status,201);
    const facts=await cardSchedule(adapter(sql),"home","one");
    assert.deepEqual(facts?.map((item:any)=>[item.kind,item.day,item.amount]).sort(),
      [["manual","2024-02-01","1500"],["regular","2024-01-12","6000"]]);
    const settle={...common,operation:"payment",cashId:"cash",method:"cash",principalMinor:"1500",sequence:2,
      obligationId,obligationRevision:1};
    assert.equal((await send({...settle,principalMinor:"1501"},"excess")).body.code,"FINANCE_SCHEDULE_EXCESS");
    assert.equal((await send(settle,"settle")).status,201);
    assert.equal((await call("obligations")).body.payableMinor,"0");
    const snapshot=(await send()).body;
    assert.deepEqual([snapshot.balanceMinor,snapshot.drawnMinor],["4500","0"]);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()?.n,-6000);
  } finally {sql.close();}
});

test("pilot scope and read-only switch stop new postings and preserve history",async()=>{
  const {sql,send,id}=await setup();
  try{
    assert.equal((await send(principal,"pilot")).status,201);
    const path="https://app.test/api/v1/books/one/finance/contracts";
    const get=async (suffix:string,flags:Record<string,string>,post=false)=>{
      const request=new Request(path+suffix+"?familyId=home",{
        method:post?"POST":"GET",headers:{cookie:"__Host-finansas_session="+"a".repeat(64),origin:"https://app.test",
          "content-type":"application/json","idempotency-key":"pilot-payment"},
        body:post?JSON.stringify(payment):undefined});
      const res=await worker.fetch(request,{DB:adapter(sql),...flags});
      return {status:res.status,body:await res.json()};
    };
    const target="/"+id+"/events";
    const base={FINANCE_EVENTS_ENABLED:"true",FINANCE_EVENTS_FAMILY:"home"};
    assert.equal((await get("",base)).body.financeEventsWritable,true);
    const authorized={FINANCE_EVENTS_ENABLED:"true"};
    assert.equal((await get("",authorized)).body.financeEventsWritable,true);
    assert.equal((await get(target,authorized)).body.events.length,1);
    for(const scope of ["","away"]){
      const flags={...base,FINANCE_EVENTS_FAMILY:scope};
      assert.equal((await get("",flags)).body.financeEventsEnabled,false);
      assert.equal((await get(target,flags)).status,404);
      assert.equal((await get(target,flags,true)).status,404);
    }
    for(const enabled of ["true","false"]){
      const flags={...base,FINANCE_EVENTS_ENABLED:enabled,FINANCE_EVENTS_READ_ONLY:"true"};
      const {body}=await get("",flags);
      assert.equal(body.financeEventsEnabled,true);
      assert.equal(body.financeEventsWritable,false);
      assert.equal((await get(target,flags,true)).status,404);
      const history=await get(target,flags);
      assert.equal(history.status,200);
      assert.equal(history.body.events.length,1);
    }
  } finally {sql.close();}
});

test("manager notices keep the original date, reason and reversal without repeating a retry",async()=>{
  const {sql,send,call}=await setup();
  try{
    const opening=await send(principal,"notice");
    assert.equal(opening.status,201);
    assert.deepEqual(await send(principal,"notice"),opening);
    const reversed=await send({...common,sequence:2,reversalOf:opening.body.id,reason:"Wrong account"},"reverse-notice");
    assert.equal(reversed.status,201);
    const feed=await call("notifications");
    assert.equal(feed.status,200);
    const notices=feed.body.notifications;
    assert.equal(notices.length,2);
    const reversal=notices.find((n:{kind:string})=>n.kind==="late_finance_reversal");
    assert.equal(reversal.contractName,"Equipment");
    assert.equal(reversal.entryId,"finance:"+reversed.body.id);
    assert.equal(reversal.reason,"Wrong account");
    assert.equal(reversal.effectiveDate,"2024-01-12");
    assert.ok(reversal.createdAt>Date.parse(reversal.effectiveDate));
    assert.equal(notices.find((n:{kind:string})=>n.kind==="late_finance").reason,principal.reason);
    assert.equal((await call("notifications","GET",undefined,"b")).status,404);
    assert.deepEqual((await call("notifications","GET",undefined,"a","read","two")).body.notifications,[]);
  }finally{sql.close();}
});

test("contract statements separate loan balance from cash including partial principal and interest",async()=>{
  for(const kind of ["lent","borrowed"]){
    const {sql,send}=await setup(kind);
    try{
      sql.exec("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','income','Interest','income')");
      const report=(query:string,actor="a")=>send(undefined,"get",actor,true,undefined,"one",query);
      assert.equal((await send(principal,"principal")).status,201);
      const result=await send({...payment,effectiveDate:"2024-02-01",interestId:kind==="lent"?"income":"expense"},"paid");
      assert.equal(result.status,201);
      const interval="&from=2024-02-01&to=2024-02-29";
      const {body}=await report(interval,"b");
      assert.equal(body.openingMinor,"100000");
      assert.equal(body.closingMinor,"90000");
      assert.equal(body.lines.length,1);
      assert.equal(body.lines[0].balanceMinor,body.closingMinor);
      assert.equal(body.cashMinor,kind==="lent"?"11000":"-11000");
      assert.equal(body.lines[0].interestMinor,"1000");
      assert.equal((await report(interval,"c")).status,404);
      for(const bad of ["&from=2024-01-01","&from=2024-02-30&to=2024-03-01",interval+"&before=2","&from=2024-01-01&to=2025-01-01"])
        assert.equal((await report(bad)).status,400);
      assert.equal((await send({...common,sequence:3,reversalOf:result.body.id,effectiveDate:"2024-03-01"},"undo")).status,201);
      assert.deepEqual((await report(interval)).body,body);
      const reversed=(await report("&from=2024-03-01&to=2024-03-31")).body;
      assert.equal(reversed.lines[0].interestMinor,"-1000");
      assert.equal(reversed.closingMinor,"100000");
      const empty=(await report("&from=2024-04-01&to=2024-04-30")).body;
      assert.equal(empty.closingMinor,"100000");
      assert.deepEqual(empty.lines,[]);
    }finally{sql.close();}
  }
});

const opening={...common,operation:"opening",principalMinor:"75000",plan:{
  name:"Already financing",firstDue:"2024-01-31",remaining:15,total:40,paid:25,paidMinor:"52000",installmentMinor:"5000"
}};

test("existing loan opens against equity, updates installment 26 only once and reverses without duplicating cash",async()=>{
  const {sql,send,call}=await setup();
  try{
    for(const plan of [{remaining:16},{remaining:0},{total:601},{paid:-1},{firstDue:"2024-02-30"},
      {firstDue:"2023-01-31",loanDate:"2023-02-01"},{name:""},{name:"4444 4444 4444 4444"},{installmentMinor:"0"},{originalMinor:"100"}]){
      assert.equal((await send({...opening,plan:{...opening.plan,...plan}})).body.code,"FINANCE_PLAN_INVALID");
    }
    for(const actor of ["b","c"]) assert.equal((await send(opening,"unauthorized",actor)).status,404);
    const start=await send(opening,"open");
    assert.equal(start.status,201,JSON.stringify(start));
    assert.deepEqual(await send(opening,"open"),start);
    assert.equal((await send({...opening,plan:{...opening.plan,paidMinor:"51000"}},"open")).status,409);
    const planId=start.body.id;
    const read=async()=> (await send()).body;
    const initial=await read();
    assert.equal(initial.drawnMinor,"100000");
    assert.equal(initial.balanceMinor,"75000");
    assert.equal(initial.plans[0].originalMinor,"100000");
    assert.equal(initial.plans[0].paidNow,25);
    assert.equal(initial.events[0].planId,planId);
    assert.equal(initial.plans[0].remainingNow,15);
    assert.equal(initial.plans[0].nextDue,"2024-01-31");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM result_lines_v2").get()?.n,0);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM cash_lines_v2").get()?.n,0);
    const trial=await call("trial-balance?from=2024-01-01&to=2024-01-31");
    assert.equal(trial.body.totals.closingCreditMinor,"75000");
    assert.equal(trial.body.rows.find((r:{kind:string})=>r.kind==="equity").closingDebitMinor,"75000");
    assert.equal((await send({...principal,sequence:2,principalMinor:"1"},"extra")).status,422);
    const part={...common,sequence:2,operation:"payment",planId,principalMinor:"2000",method:"transfer",cashId:"cash"};
    const a=await send(part,"a");
    assert.equal(a.status,201);
    assert.equal((await read()).plans[0].paidNow,25);
    const b=await send({...part,sequence:3,interestMinor:"1000",interestId:"expense"},"b");
    assert.equal(b.status,201);
    const p=(await read()).plans[0];
    assert.deepEqual([p.balanceMinor,p.paidSinceMinor,p.remainingNow,p.paidNow,p.nextDue],["71000","5000",14,26,"2024-02-29"]);
    const c=await send({...part,sequence:4,principalMinor:"5000"},"c");
    assert.equal((await read()).plans[0].nextDue,"2024-03-31");
    const statement=(await send(undefined,"read","a",true,undefined,"one","&from=2024-01-01&to=2024-12-31")).body;
    assert.equal(statement.lines[0].operation,"opening");
    assert.equal(statement.cashMinor,"-10000");
    assert.equal(statement.closingMinor,"66000");
    const reverse=(sequence:number,reversalOf:string)=>send({...common,sequence,reversalOf},"rev"+sequence);
    assert.equal((await reverse(5,planId)).status,409);
    assert.equal((await reverse(5,c.body.id)).status,201);
    assert.equal((await reverse(6,b.body.id)).status,201);
    assert.equal((await reverse(7,a.body.id)).status,201);
    assert.deepEqual((await read()).plans,initial.plans);
    assert.equal((await reverse(8,planId)).status,201);
    assert.deepEqual((await read()).plans,[]);
    assert.equal((await read()).balanceMinor,"0");
    assert.equal((await read()).drawnMinor,"0");
    assert.equal((await send({...opening,sequence:9},"reopen")).status,201);
  }finally{sql.close();}
});

test("two card opening plans cannot pay each other or fund unrelated spending",async()=>{
  const {sql,send}=await setup("card");
  try{
    const first=await send(opening);
    const second=await send({...opening,sequence:2,principalMinor:"14000",plan:{
      name:"Second",firstDue:"2024-01-31",remaining:14,installmentMinor:"1000"
    }},"second");
    assert.equal(first.status,201);
    assert.equal(second.status,201);
    const part={...common,sequence:3,operation:"payment",principalMinor:"15000",cashId:"cash",method:"deposit"};
    assert.equal((await send(part,"unassigned")).body.code,"FINANCE_PLAN_BALANCE");
    assert.equal((await send({...part,planId:second.body.id},"wrong")).body.code,"FINANCE_PLAN_BALANCE");
    assert.equal((await send({...part,planId:"other"},"unknown")).body.code,"FINANCE_PLAN_INVALID");
    const valid={...part,planId:first.body.id};
    const receipt=await send(valid,"valid");
    assert.equal(receipt.status,201);
    assert.deepEqual(await send(valid,"valid"),receipt);
    const [a,b]=(await send()).body.plans;
    assert.equal(a.remainingNow,12);
    assert.equal(a.paidNow,28);
    assert.equal(b.remainingNow,14);
    assert.equal(b.paidNow,null);
    assert.equal((await send({...common,sequence:4,operation:"purchase",principalMinor:"10000",purchaseId:"expense"},"purchase")).status,201);
    assert.equal((await send({...part,principalMinor:"10000",sequence:5},"payPurchase")).status,201);
    assert.deepEqual((await send()).body.plans,[a,b]);
    assert.equal((await send({...part,principalMinor:"14000",sequence:6,planId:b.id},"payoff")).status,201);
    assert.equal((await send()).body.plans[1].nextDue,null);
    assert.equal((await send()).body.plans[1].remainingNow,0);
    assert.equal(sql.prepare("SELECT SUM(result_minor) n FROM result_lines_v2").get()?.n,-10000);
  }finally{sql.close();}
});

test("opening plan rejects active manual obligations, lent principal and previous disbursements",async()=>{
  for(const kind of ["lent","borrowed"]){
    const {send,call,id,sql}=await setup(kind);
    try{
      if(kind==="lent"){
        assert.equal((await send(opening)).status,422);
        continue;
      }
      const due={kind:"loan",direction:"payable",contractId:id,currency:"USD",counterparty:"Bank",amountMinor:"10000",dueDate:"2024-02-01"};
      assert.equal((await call("obligations","POST",due)).status,201);
      assert.equal((await send(opening)).body.code,"FINANCE_PLAN_SCHEDULE");
    }finally{sql.close();}
  }
  const {send,sql}=await setup();
  try{
    assert.equal((await send(principal)).status,201);
    assert.equal((await send({...opening,sequence:2},"bad")).status,409);
  }finally{sql.close();}
});

test("card dates predate setup without booking a second purchase or paying the bank",async()=>{
  const {sql,send}=await setup("card");
  try{
    const plans=async(actor="a",book="one",enabled=true)=>{
      const res=await worker.fetch(new Request("https://app.test/api/v1/books/"+book+"/finance/contracts?familyId=home&view=card-dates",
        {headers:{cookie:"__Host-finansas_session="+actor.repeat(64)}}),
        {DB:adapter(sql),FINANCE_EVENTS_ENABLED:String(enabled)});
      return {status:res.status,body:await res.json()};
    };
    const data={...opening,plan:{...opening.plan,purchaseDate:"2023-12-20",firstDue:"2024-01-05"}};
    for(const purchaseDate of ["2023-02-29","2024-01-06","2024-02-01","",123]){
      assert.equal((await send({...data,plan:{...data.plan,purchaseDate}})).body.code,"FINANCE_PLAN_INVALID");
    }
    const saved=await send(data,"old");
    assert.equal(saved.status,201);
    assert.equal((await send()).body.plans[0].purchaseDate,"2023-12-20");
    assert.equal((await send()).body.plans[0].nextDue,"2024-01-05");
    assert.equal(sql.prepare("SELECT count(*) n FROM cash_lines_v2").get()?.n,0);
    assert.equal(sql.prepare("SELECT count(*) n FROM result_lines_v2").get()?.n,0);
    const snapshot=await plans();
    assert.equal(snapshot.status,200,JSON.stringify(snapshot.body));
    assert.deepEqual(snapshot.body.facts.map((f:{amount:string})=>f.amount),["75000"]);
    assert.equal((await plans("c")).status,404);
    assert.equal((await plans("a","one",false)).status,404);
    assert.deepEqual((await plans("a","two")).body.facts,[]);
    assert.deepEqual((await plans("b")).body,snapshot.body);
    const abono=await send({...payment,principalMinor:"5000",interestMinor:"0",interestId:undefined,planId:saved.body.id},"partial");
    assert.equal(abono.status,201,JSON.stringify(abono.body));
    assert.equal((await send()).body.plans[0].nextDue,"2024-02-29");
    assert.equal((await plans()).body.facts[0].amount,"70000");
    assert.equal((await send({...common,sequence:3,reversalOf:abono.body.id},"undo")).status,201);
    assert.deepEqual((await plans()).body,snapshot.body);
    assert.equal((await send({...common,sequence:4,reversalOf:saved.body.id},"remove")).status,201);
    assert.deepEqual((await plans()).body.facts,[]);
  }finally{sql.close();}
});

test("loan history, overdue dates, distinct prepayments, insurance, payoff and reversals",async()=>{
  const {sql,send}=await setup();
  try{
    const plan={...opening.plan,loanDate:"2021-01-20",firstDue:"2023-12-31",dueDay:31,rateUnits:120000,
      insuranceMinor:"150",adminMinor:"50"};
    for(const wrong of [{loanDate:"2024-01-05"},{loanDate:"2020-02-30"},{dueDay:32},{rateUnits:-1},{adminMinor:"5000"}])
      assert.equal((await send({...opening,plan:{...plan,...wrong}})).status,422);
    const start=await send({...opening,plan},"open-loan");
    assert.equal(start.status,201);
    const planId=start.body.id;
    const read=async()=> (await send()).body.plans[0];
    const initial=await read();
    assert.equal(initial.nextDue,"2023-12-31");
    assert.equal(initial.loanDate,plan.loanDate);
    const pay={...common,sequence:2,operation:"payment",cashId:"cash",method:"cash",planId,principalMinor:"10000",loanAction:"shorten"};
    for(const wrong of [{loanAction:"payoff"},{loanAction:"reduce"},{loanAction:"unknown"},{planId:undefined},{interestMinor:"100",interestId:"expense"}])
      assert.equal((await send({...pay,...wrong})).status,422);
    const extra=await send(pay,"shorter");
    assert.equal(extra.status,201);
    assert.deepEqual(await send(pay,"shorter"),extra);
    assert.equal((await read()).paidNow,25);
    assert.equal((await read()).balanceMinor,"65000");
    const recast=await send({...pay,sequence:3,loanAction:"reduce",revisedMinor:"4200"},"lower");
    assert.equal(recast.status,201);
    const part={...pay,sequence:4,loanAction:undefined,principalMinor:"3450",interestMinor:"550",feeMinor:"200",
      interestId:"expense",feeId:"expense",insuranceMinor:"150"};
    assert.equal((await send({...part,insuranceMinor:"201"})).status,422);
    const paid=await send(part,"receipt");
    assert.equal(paid.status,201);
    const updated=await read();
    assert.deepEqual([updated.balanceMinor,updated.paidNow,updated.nextDue],["51550",26,"2024-01-31"]);
    const response=await worker.fetch(new Request("https://app.test/api/v1/books/one/finance/contracts?familyId=home&view=commitments",
      {headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}}),{DB:adapter(sql),FINANCE_EVENTS_ENABLED:"true"});
    assert.equal(response.status,200);
    const data=await response.json();
    const loan=data.facts.find((fact:{kind:string})=>fact.kind==="loan");
    assert.equal(loan.amount,updated.balanceMinor);
    assert.equal(JSON.parse(loan.paid).length,3);
    assert.equal(data.facts.length,2);
    const payoff=await send({...pay,sequence:5,loanAction:"payoff",principalMinor:"51550"},"close");
    assert.equal(payoff.status,201);
    assert.equal((await read()).remainingNow,0);
    const statement=(await send(undefined,"read","a",true,undefined,"one","&from=2024-01-01&to=2024-12-31")).body;
    assert.equal(statement.cashMinor,"-75750");
    let sequence=6;
    for(const previous of [payoff,paid,recast,extra]){
      const reverse=await send({...common,reversalOf:previous.body.id,sequence:sequence++},"undo"+sequence);
      assert.equal(reverse.status,201);
    }
    assert.deepEqual(await read(),initial);
  }finally{sql.close();}
});

test("one full new loan disbursement can carry a schedule without a second opening",async()=>{
  const {send,sql}=await setup();
  try{
    const plan={name:"New",loanDate:common.effectiveDate,firstDue:"2024-02-01",installmentMinor:"10000",remaining:10,rateUnits:0};
    for(const wrong of [{loanDate:"2022-05-01"},{paid:1},{firstDue:"2024-01-01"}]){
      assert.equal((await send({...principal,plan:{...plan,...wrong}})).status,422);
    }
    assert.equal((await send({...principal,principalMinor:"90000",plan})).status,422);
    const saved=await send({...principal,plan},"new");
    assert.equal(saved.status,201);
    const info=(await send()).body;
    assert.equal(info.plans[0].balanceMinor,"100000");
    assert.equal(info.plans[0].paidSinceMinor,"0");
    assert.equal(info.drawnMinor,"100000");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM cash_lines_v2").get()?.n,1);
    const receipt=await send({...payment,interestMinor:"0",interestId:undefined,planId:saved.body.id},"first");
    assert.equal(receipt.status,201);
    assert.equal((await send()).body.plans[0].nextDue,"2024-03-01");
    assert.equal((await send({...common,sequence:3,reversalOf:saved.body.id},"wrong")).status,409);
    assert.equal((await send({...common,sequence:3,reversalOf:receipt.body.id},"undo")).status,201);
    assert.equal((await send({...common,sequence:4,reversalOf:saved.body.id},"undo2")).status,201);
    assert.deepEqual((await send()).body.plans,[]);
    assert.equal((await send({...principal,sequence:5,plan},"redraw")).status,201);
  }finally{sql.close();}
});
