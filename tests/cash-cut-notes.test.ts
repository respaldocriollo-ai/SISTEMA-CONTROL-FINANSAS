import test from "node:test";
import assert from "node:assert/strict";
import {adapter, fixture} from "./planning-fixture.ts";
import {cashCutReportRoute} from "../src/cash-cut-report.ts";
import {buildCashCutFile, buildCashCutShareFile, loadCashCutRange, validateCashCutPart} from "../public/cash-cut.js";

const from = "2025-01-02", to = "2025-01-19";
async function setup() {
  const {sql} = await fixture();
  sql.exec(`
    INSERT INTO ledger_accounts (family_id,book_id,id,name,kind) VALUES
      ('home','one','visit','Consulta','income'),('home','one','box2','Otra caja','cash');
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('g','home','one','cash'),('g','home','one','visit');
  `);
  const charge = sql.prepare(`INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,
    amount_minor,kind,cash_account_id,category_account_id,note,idempotency_key,request_hash,payment_lines,
    cashier_grant_id,attendance_record) VALUES('home','one',?,?,?,100,'USD',3000,'income',?,'visit',?,?,'h',?,?,1)`);
  for (const [id,actor,date,cash,note] of [
    ["first","c",from,"cash","Turno A"], ["another","a",from,"cash","Solo titular"],
    ["other","a",from,"box2","Caja ajena"], ["last","c",to,"cash","Turno B"],
    ["empty","c",to,"cash",""]
  ]) charge.run(id,actor,date,cash,note,id,JSON.stringify([{accountId:cash,method:"cash",amountMinor:2000},
      {accountId:cash,method:"transfer",amountMinor:1000}]),actor==="c"?"g":null);
  const visit = sql.prepare(`INSERT INTO free_visits(family_id,book_id,account_id,id,effective_date,
    category_id,category_name,reason,reference,authorized_by,note,late_reason,actor_id,created_at)
    VALUES ('home','one','cash',?,?,'visit','Seguimiento',?,'CODIGO','AUTORIZA',?,'TARDIO',?,6)`);
  visit.run("free",from,"control","Control A","c");
  visit.run("previous",to,"prepaid","Pagada B","c");
  visit.run("cancelled",from,"staff","Cancelada","c");
  visit.run("owner",from,"family","Privada","a");
  sql.exec("UPDATE free_visits SET cancelled_at=7,cancelled_by='a',cancel_reason='MOTIVO' WHERE id='cancelled'");
  const db = adapter(sql);
  async function read(user="c",range={from,to},notes=true,accountId="cash") {
    const q = new URLSearchParams({familyId:"home",accountId,...range});
    if (notes) q.set("includeNotes","1");
    const request = new Request("https://app.test/api/v1/books/one/cash-cut-report?"+q,
      {headers:{cookie:"__Host-finansas_session="+user.repeat(64)}});
    const res = await cashCutReportRoute(request,db,new Headers());
    assert.ok(res);
    return res;
  }
  return {sql,read};
}

test("cut detail uses notebook permissions, one note per receipt, no internal fields and no revoked access", async t=>{
  const {sql,read} = await setup();
  t.after(()=>sql.close());
  const res = await read();
  assert.equal(res.status,200);
  assert.match(res.headers.get("cache-control")??"",/private, no-store/);
  const report = validateCashCutPart(await res.json(),{from,to});
  assert.equal(report.attendances.length,4);
  assert.equal(report.visitNotes.length,5);
  assert.deepEqual(report.visitNotes.map((v:{note:string})=>v.note).sort(),["","Control A","Pagada B","Turno A","Turno B"]);
  assert.doesNotMatch(JSON.stringify(report),/Solo titular|Privada|Caja ajena|Cancelada|CODIGO|AUTORIZA|TARDIO|MOTIVO/);
  const owner = await (await read("a")).json();
  assert.equal(owner.visitNotes.length,7);
  assert.match(JSON.stringify(owner),/Solo titular/);
  assert.match(JSON.stringify(owner),/Privada/);
  assert.doesNotMatch(JSON.stringify(owner),/Caja ajena|Cancelada|CODIGO|AUTORIZA|TARDIO|MOTIVO/);
  assert.equal((await (await read("c",{from,to},false)).json()).visitNotes,undefined);
  assert.equal((await read("c",{from,to},true,"box2")).status,404);
  assert.equal((await read("b")).status,404);
  assert.equal((await read("x")).status,401);
  sql.exec("UPDATE cashier_grants SET revoked_at=101 WHERE id='g'");
  assert.equal((await read()).status,404);
});

test("multi-page cut joins notes by receipt, omits unselected dates and refuses ambiguous detail",async t=>{
  const {sql,read} = await setup();
  t.after(()=>sql.close());
  const report = await loadCashCutRange(from,to,async (range:{from:string;to:string})=>
    (await read("c",range)).json(),new AbortController().signal);
  assert.equal(report.visitNotes.length,5);
  const selection = new Set([from]);
  const pdf = Buffer.from(await buildCashCutFile(report,"es","pdf",selection).arrayBuffer());
  assert.deepEqual(Buffer.from(await buildCashCutShareFile(report,"es",selection).arrayBuffer()),pdf);
  for(const value of ["Control A","Turno A","Acceso restringido","0.00 USD","20.00 USD","10.00 USD"])
    assert.ok(pdf.includes(Buffer.from(value).toString("hex")),value);
  for(const value of ["Turno B","Pagada B","Solo titular","Privada"])
    assert.ok(!pdf.includes(Buffer.from(value).toString("hex")),value);
  const later = Buffer.from(await buildCashCutFile(report,"es","pdf",new Set([to])).arrayBuffer());
  for(const value of ["Pagada B","Turno B","Sin nota registrada"])
    assert.ok(later.includes(Buffer.from(value).toString("hex")),value);
  const paid = report.visitNotes.find((v:{entryId:string})=>v.entryId==="first");
  for(const bad of [paid,{...paid,entryId:"wrong"},{...paid,date:to},{...paid,recordedAt:200},
      {...paid,kind:"control",entryId:null}])
    assert.throws(()=>validateCashCutPart({...report,visitNotes:[...report.visitNotes,bad]},{from,to}),/INVALID_REPORT_RESPONSE/);
});
