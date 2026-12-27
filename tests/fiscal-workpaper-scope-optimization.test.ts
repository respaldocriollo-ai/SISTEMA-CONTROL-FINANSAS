import test from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {fiscalWorkpaperRoute} from "../src/fiscal-workpaper.ts";

async function scopedFixture(){
  const {sql}=await fixture();
  const db=adapter(sql);
  const issuerTaxId="0000000000001";
  sql.exec(`INSERT INTO legal_entities(family_id,id,name,country,tax_identifier)
    VALUES('home','ec','Synthetic holder','EC','${issuerTaxId}');
    UPDATE books SET legal_entity_id='ec' WHERE family_id='home' AND id='one';
    UPDATE sessions SET expires_at=${Date.now()+86400000} WHERE user_id='a';`);
  const assignment=sql.prepare(`SELECT id FROM book_legal_entity_events
    WHERE family_id='home' AND book_id='one' ORDER BY rowid DESC LIMIT 1`).get()!.id as string;
  let sequence=0;
  function add(event:Record<string,unknown>,priorVersion:number){
    const batchId=`scope-batch-${++sequence}`;
    const eventId=String(event.eventId);
    const invoiceId=String(event.invoiceId);
    const version=Number(event.version);
    const eventBatch=sql.prepare(`INSERT INTO invoice_inbox_batches
      (family_id,book_id,legal_entity_id,id,actor_id,received_at,assignment_id,issuer_tax_id,establishment,point_of_sale,
       currency,idempotency_key,fingerprint,prior_versions,receipt)
      VALUES('home','one','ec',?,'a',? ,? ,?,'001','001','USD',?,'${"b".repeat(64)}',?,?)`);
    eventBatch.run(batchId,Date.now(),assignment,issuerTaxId,`scope-key-${sequence}`,
      JSON.stringify([[invoiceId,priorVersion]]),JSON.stringify({reviewRequired:true,accepted:1,duplicates:0,invoices:[]}));
    sql.prepare(`INSERT INTO invoice_inbox_events
      (family_id,book_id,legal_entity_id,batch_id,received_at,event_id,invoice_id,version,establishment,point_of_sale,event,projection)
      VALUES('home','one','ec',?,?,?,?,?,'001','001',?,NULL)`)
      .run(batchId,Date.now(),eventId,invoiceId,version,JSON.stringify(event));
  }
  async function read(month:string){
    const response=await fiscalWorkpaperRoute(new Request(
      `https://app.test/api/v1/families/home/legal-entities/ec/fiscal-workpaper?month=${month}`,
      {headers:{cookie:"__Host-finansas_session="+"a".repeat(64)}}),db,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json()};
  }
  const base={establishment:"001",pointOfSale:"001",issuerTaxId,currency:"USD"};
  add({...base,eventId:"invoice-a-v1",invoiceId:"invoice-a",version:1,kind:"issued",date:"2024-01-31",
    amountMinor:"1100",baseMinor:"1000",taxMinor:"100",number:"001-001-000000001",dueDate:"2024-02-29"},0);
  add({...base,eventId:"invoice-a-v2",invoiceId:"invoice-a",version:2,kind:"credit",date:"2024-02-02",
    amountMinor:"220",baseMinor:"200",taxMinor:"20",creditId:"credit-a"},1);
  add({...base,eventId:"invoice-a-v3",invoiceId:"invoice-a",version:3,kind:"voided",date:"2024-03-03",
    voidId:"void-a"},2);
  add({...base,eventId:"invoice-a-v4",invoiceId:"invoice-a",version:4,kind:"paid",date:"2024-03-10",
    amountMinor:"500",paymentId:"payment-a",lines:[{method:"cash",amountMinor:"200"},
      {method:"transfer",amountMinor:"300"}]},3);
  add({...base,eventId:"invoice-a-v5",invoiceId:"invoice-a",version:5,kind:"refunded",date:"2024-04-04",
    amountMinor:"50",paymentId:"payment-a",refundId:"refund-a",
    lines:[{method:"transfer",amountMinor:"50"}]},4);
  return {sql,read,add,base};
}

test("month filtering keeps full invoice version history for credit and void residuals",async()=>{
  const {sql,read}=await scopedFixture();
  try{
    const january=await read("2024-01");
    assert.equal(january.status,200);
    assert.equal(january.body.projects[0].issuedMinor,"1100");
    assert.equal(january.body.projects[0].documentNetMinor,"1100");
    assert.deepEqual(january.body.projects[0].taxBreakdown,{
      issuedBaseMinor:"1000",issuedTaxMinor:"100",creditedBaseMinor:"0",creditedTaxMinor:"0",
      voidedBaseMinor:"0",voidedTaxMinor:"0",documentBaseNetMinor:"1000",documentTaxNetMinor:"100"});

    const february=await read("2024-02");
    assert.equal(february.status,200);
    assert.equal(february.body.projects[0].creditedMinor,"220");
    assert.equal(february.body.projects[0].documentNetMinor,"-220");

    const march=await read("2024-03");
    assert.equal(march.status,200);
    assert.equal(march.body.projects[0].voidedMinor,"880","the March void must retain the January issue less February credit");
    assert.equal(march.body.projects[0].documentNetMinor,"-880");
    assert.equal(march.body.projects[0].collectedMinor,"500");
    assert.deepEqual(Object.fromEntries(march.body.projects[0].collectionsByMethod.map((row:{method:string;amountMinor:string})=>
      [row.method,row.amountMinor])),{cash:"200",transfer:"300",deposit:"0",credit_card:"0",debit_card:"0",card:"0",other:"0",unclassified:"0"});
    assert.deepEqual(march.body.projects[0].taxBreakdown,{
      issuedBaseMinor:"0",issuedTaxMinor:"0",creditedBaseMinor:"0",creditedTaxMinor:"0",
      voidedBaseMinor:"800",voidedTaxMinor:"80",documentBaseNetMinor:"-800",documentTaxNetMinor:"-80"});

    const april=await read("2024-04");
    assert.equal(april.status,200);
    assert.equal(april.body.projects[0].refundedMinor,"50");
    assert.equal(april.body.projects[0].refundsByMethod.find((row:{method:string})=>row.method==="transfer")?.amountMinor,"50");
  }finally{sql.close();}
});

test("holder-wide tax integrity still rejects an unrelated malformed historical document",async()=>{
  const {sql,read,add,base}=await scopedFixture();
  try{
    add({...base,eventId:"old-bad-v1",invoiceId:"old-bad",version:1,kind:"issued",date:"2023-11-01",
      amountMinor:"111",baseMinor:"100",taxMinor:"10",number:"001-001-000000002",dueDate:"2023-12-01"},0);
    const report=await read("2024-01");
    assert.equal(report.status,409);
    assert.equal(report.body.code,"FISCAL_DOCUMENT_CHANGED");
    assert.equal(report.body.totals,undefined);
  }finally{sql.close();}
});
