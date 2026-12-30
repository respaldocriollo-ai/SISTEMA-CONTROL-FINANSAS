import assert from "node:assert/strict";
import {test} from "node:test";
import {tokenHash} from "../src/identity/crypto.ts";
import {adapter,fixture} from "./planning-fixture.ts";
import {cashCutReportRoute} from "../src/cash-cut-report.ts";

const {buildCashCutFile, buildCashCutShareFile, loadCashCutRange} = await import("../public/cash-cut.js" as string);
const first = "2025-01-01", second = "2025-01-20";
const freeVisits = {control:1, staff:1, family:1, courtesy:0, authorized:0, prepaid:1};
const contains = (pdf:string,phrase:string) => [...pdf.matchAll(/<([0-9a-f]+)> Tj/g)]
  .map(m=>Buffer.from(m[1],"hex").toString("latin1")).join(" | ").includes(phrase);

function sample({from,to}:{from:string;to:string}) {
  const inRange=(row:{date:string})=>row.date>=from && row.date<=to;
  return {
    project:"PRIVATE", account:"Desk", from, to, today:second, generatedAt:"2025-01-21T00:00:00Z", timeZone:"UTC",
    days:[{date:first,currency:"USD",attentions:5,freeVisits,note:"PRIVATE",authorizedBy:"PRIVATE"},
      {date:second,currency:"USD",attentions:null,freeVisits:{...freeVisits,control:0,family:0,prepaid:0,staff:0,courtesy:2}}],
    attendances:[{id:"PRIVATE_ID",date:first,currency:"USD",isReversal:false,isReversed:false,recordedAt:Date.parse(first),
      amountMinor:"3000",signedMinor:"3000",payments:[{method:"transfer",amountMinor:"3000",signedMinor:"3000"}]}].filter(inRange),
    financeMovements:[],
  };
}
async function read() {
  return loadCashCutRange(first, second, async(range:{from:string;to:string})=>{
    const data=sample(range);
    data.days=data.days.filter(day=>day.date>=range.from&&day.date<=range.to);
    return data;
  }, new AbortController().signal);
}

test("cash cuts distinguish free, prepaid and paid activity without adding the manual count",async()=>{
  const report=await read();
  const chosen=new Set([first]);
  for(const [language,labels] of [
    ["es",["Total con detalle | 5","Pagadas vigentes | 1","Sin costo | 3","Pagadas antes | 1","Personal: 1","Familiares: 1","Control incluido: 1"]],
    ["en",["Itemized total | 5","Active paid visits | 1","Free visits | 3","Paid earlier | 1","Staff: 1","Family: 1","Included follow-up: 1"]]
  ] as const){
    const internal=await buildCashCutFile(report,language,"pdf",chosen).text();
    const shared=await buildCashCutShareFile(report,language,chosen).text();
    assert.ok(!contains(shared,"PRIVATE"));
    for(const pdf of [internal,shared]) {
      for(const label of labels) assert.ok(contains(pdf,label), label);
      assert.ok(!contains(pdf,language==="es"?"Cortesía: 2":"Courtesy: 2"));
      assert.ok(contains(pdf,"30.00 USD"));
    }
    const sheet=await buildCashCutFile(report,language,"xlsx",chosen).text();
    assert.ok(sheet.includes('autoFilter ref="A1:AC2"'));
    assert.match(sheet,/<c r="U2" s="\d+"><v>5<\/v>/);
    assert.match(sheet,/<c r="V2" s="\d+"><v>1<\/v>/);
    assert.match(sheet,/<c r="W2" s="\d+"><v>3<\/v>/);
    assert.match(sheet,/<c r="X2" s="\d+"><v>1<\/v>/);
  }
  for(const file of [buildCashCutFile(report,"es","pdf"),buildCashCutShareFile(report,"es")]){
    const pdf=await file.text();
    assert.ok(contains(pdf,"Total con detalle | 7"));
    assert.ok(contains(pdf,"Cortesía: 2"));
  }
});

test("free activity summaries reject invalid counts",async()=>{
  await assert.rejects(loadCashCutRange(first,first,async()=>{
    const data=sample({from:first,to:first});
    return {...data,days:[{...data.days[0],freeVisits:{...freeVisits,staff:-1}}]};
  },new AbortController().signal),/INVALID_REPORT_RESPONSE/);
});

test("cashier report isolates free visits and shows retained change exactly once in the saved cash total",async()=>{
  const {sql}=await fixture();
  try {
    sql.exec(`
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
        ('home','one','other','Desk B','cash'),('home','one','service','Service','income');
      INSERT INTO cashier_grants VALUES ('shift','home','one','c','a',1,NULL);
      INSERT INTO cashier_accounts VALUES ('shift','home','one','cash'),('shift','home','one','service');
      INSERT INTO journal_entries (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
        cash_account_id,category_account_id,note,idempotency_key,request_hash,payment_lines,attendance_record)
      VALUES ('home','one','payment','a','2025-01-01',2,'USD',1500,'income','cash','service','',
        'payment','hash','[{"accountId":"cash","method":"cash","amountMinor":1500}]',1);
      INSERT INTO change_events VALUES
        ('home','one','cash','hold','2025-01-01','PRIVATE','hold',500,'payment','a',null,2),
        ('home','one','cash','refund','2025-01-01','PRIVATE','refund',-200,NULL,'a',null,3);
      INSERT INTO cash_account_closures
        (family_id, book_id, account_id, effective_date, id, closed_by, closed_at, currency,
          opening_cash_minor, counted_cash_minor, cash_net_minor, transfer_net_minor, card_net_minor,
          other_net_minor, deposit_net_minor, credit_card_net_minor, debit_card_net_minor,
          internal_cash_net_minor, unspecified_count, note)
      VALUES ('home','one','cash','2025-01-01','close-1','a',4,'USD',100,1900,1800,0,0,0,0,0,0,0,0,'PRIVATE');
      INSERT INTO change_events VALUES
        ('home','one','cash','later','2025-01-01','PRIVATE','refund',-300,NULL,'a',null,5);
    `);
    const insert=sql.prepare(`INSERT INTO free_visits(family_id,book_id,account_id,id,effective_date,
      category_id,category_name,reason,reference,authorized_by,note,late_reason,actor_id,created_at)
      VALUES ('home','one',?,?,?,'service','PRIVATE',?,'PRIVATE','PRIVATE','PRIVATE','PRIVATE','a',6)`);
    insert.run("cash","at-close",first,"staff");
    insert.run("cash","after",second,"family");
    insert.run("cash","before",second,"prepaid");
    insert.run("cash","cancelled",second,"control");
    insert.run("cash","outside","2024-12-31","authorized");
    insert.run("other","other-box",second,"courtesy");
    sql.exec("UPDATE free_visits SET cancelled_at=7,cancelled_by='a',cancel_reason='PRIVATE' WHERE id='cancelled'");
    const db=adapter(sql);
    const request=async(account:string)=>{
      const query=new URLSearchParams({accountId:account,familyId:"home",from:first,to:second});
      const req=new Request("https://app.test/api/v1/books/one/cash-cut-report?"+query,{
        headers:{cookie:"__Host-finansas_session="+"c".repeat(64)}});
      const reply=await cashCutReportRoute(req,db,new Headers());
      assert.ok(reply);
      return reply;
    };
    assert.equal((await request("other")).status,404);
    const reply=await request("cash");
    assert.equal(reply.status,200);
    const report=await reply.json();
    assert.doesNotMatch(JSON.stringify(report),/PRIVATE/);
    assert.equal(report.attendances.length,1);
    assert.equal(report.days.length,2);
    const [closed,open]=report.days;
    assert.equal(closed.freeVisits.staff,1);
    assert.equal(closed.attentionAfterClose,1);
    assert.equal(closed.changeNet,"300");
    assert.equal(closed.changed,1);
    assert.equal(closed.expected,"1900");
    assert.equal(closed.difference,"0");
    assert.equal(open.date,second);
    assert.deepEqual(open.freeVisits,{control:0,staff:0,family:1,courtesy:0,authorized:0,prepaid:1});
    assert.equal(open.closureId,null);
    const pdf=await buildCashCutFile(report,"es","pdf").text();
    const shared=await buildCashCutShareFile(report,"es").text();
    assert.ok(contains(pdf,"Cambio neto incluido en efectivo: 3.00 USD"));
    assert.ok(!contains(shared,"Cambio neto"));
    assert.ok(contains(shared,"Total con detalle | 4"));
    const workbook=await buildCashCutFile(report,"es","xlsx").text();
    assert.match(workbook,/<c r="AD2" s="\d+"><v>3.00<\/v>/);
    sql.exec("UPDATE free_visits SET cancelled_at=9, cancelled_by='a', cancel_reason='PRIVATE' WHERE id='at-close'");
    const afterCancel=await (await request("cash")).json();
    assert.equal(afterCancel.days[0].attentionAfterClose,1);
    assert.equal(afterCancel.days[0].freeVisits,undefined);
    assert.equal(afterCancel.days[0].expected,"1900");
    sql.exec("UPDATE cashier_grants SET revoked_at=8 WHERE id='shift'");
    assert.equal((await request("cash")).status,404);
  }finally{sql.close();}
});

test("payment detail separates applied credit from cash, including full credit and reversals",async()=>{
  const {sql}=await fixture();
  try {
    sql.exec(`
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','service','Service','income');
      INSERT INTO journal_entries (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
        cash_account_id,category_account_id,note,idempotency_key,request_hash,payment_lines,attendance_record)
      VALUES ('home','one','p1','a','2025-01-01',1,'USD',1500,'income','cash','service','','p1','hash1','[{"accountId":"cash","method":"cash","amountMinor":1500}]',1),
        ('home','one','p2','a','2025-01-01',2,'USD',1500,'income','cash','service','','p2','hash2','[{"accountId":"cash","method":"cash","amountMinor":1500}]',1),
        ('home','one','p3','a','2025-01-01',3,'USD',500,'income','cash','service','','p3','hash3','[{"accountId":"cash","method":"cash","amountMinor":500}]',1);
      INSERT INTO change_events VALUES
        ('home','one','cash','hold','2025-01-01','PRIVATE','hold',900,'p1','a',null,1),
        ('home','one','cash','apply','2025-01-01','PRIVATE','apply',-400,'p2','a',null,2),
        ('home','one','cash','full','2025-01-01','PRIVATE','apply',-500,'p3','a',null,3);
      INSERT INTO journal_entries (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,
        cash_account_id,category_account_id,note,idempotency_key,request_hash,payment_lines,attendance_record,reversal_of_entry_id,reversal_reason)
      VALUES ('home','one','p4','a','2025-01-01',4,'USD',1500,'expense','cash','service','','p4','hash4','[{"accountId":"cash","method":"cash","amountMinor":1500}]',0,'p2','Correction');
    `);
    const query=new URLSearchParams({accountId:"cash",familyId:"home",from:first,to:first});
    const req=new Request("https://app.test/api/v1/books/one/cash-cut-report?"+query,{
      headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}});
    const reply=await cashCutReportRoute(req,adapter(sql),new Headers());
    assert.ok(reply);
    assert.equal(reply.status,200);
    const data=await reply.json();
    const report=await loadCashCutRange(first,first,async()=>data,new AbortController().signal);
    assert.deepEqual(report.attendances.map((row:{payments:{method:string;signedMinor:string}[]})=>
      row.payments.map(payment=>[payment.method,payment.signedMinor])),[
      [["cash","1500"]],[["cash","1100"],["credit_applied","400"]],[["credit_applied","500"]],
      [["cash","-1100"],["credit_applied","-400"]]]);
    const shared=await buildCashCutShareFile(report,"es").text();
    assert.ok(contains(shared,"Saldo aplicado: 4.00 USD"));
    assert.ok(contains(shared,"Saldo aplicado: -4.00 USD"));
    assert.ok(!contains(shared,"PRIVATE"));
    const workbook=await buildCashCutFile(report,"es","xlsx").text();
    assert.match(workbook,/<c r="N3" s="\d+"><v>4.00<\/v>/);
    assert.match(workbook,/<c r="N5" s="\d+"><v>-4.00<\/v>/);
    sql.exec("INSERT INTO users VALUES ('watch','Watcher','x',NULL)");
    sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)")
      .run(await tokenHash("d".repeat(64)),"watch",Date.now(),Date.now()+60_000);
    sql.exec(`INSERT INTO supervisor_grants(id,family_id,book_id,user_id,granted_by,created_at,account_ids)
      VALUES ('view','home','one','watch','a',1,'["cash"]')`);
    const review=await cashCutReportRoute(new Request(req.url,{
      headers:{cookie:"__Host-finansas_session="+"d".repeat(64)}}),adapter(sql),new Headers());
    assert.ok(review);
    assert.equal(review.status,200);
    const supervision=await review.json();
    assert.doesNotMatch(JSON.stringify(supervision),/PRIVATE/);
    const day=supervision.supervision.days[0];
    assert.equal(day.incomeMinor,"2000");
    assert.equal(day.cashIncomeMinor,"1500");
    assert.equal(day.methods.find((line:{method:string})=>line.method==="credit_applied").incomeMinor,"500");
  } finally {sql.close();}
});

test("a deferred sale keeps the money and counts only the fulfilled prepaid visit",async()=>{
  const report=await read();
  report.attendances[0].isDeferred=true;
  const chosen=new Set([first]);
  for(const file of [buildCashCutFile(report,"es","pdf",chosen),buildCashCutShareFile(report,"es",chosen)]){
    const pdf=await file.text();
    for(const label of ["Total con detalle | 4","Pagadas vigentes | 0","Pagadas antes | 1","Reprogramada","30.00 USD"])
      assert.ok(contains(pdf,label),label);
  }
  const sheet=await buildCashCutFile(report,"es","xlsx",chosen).text();
  assert.ok(sheet.includes("Reprogramada"));
  assert.match(sheet,/<c r="V2" s="\d+"><v>0<\/v>/);
});
