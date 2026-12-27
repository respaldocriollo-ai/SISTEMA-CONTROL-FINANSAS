import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {tokenHash} from "../src/identity/crypto.ts";
import {projectInvoiceBatch} from "../src/integrations/invoice.ts";
import {invoicePortfolioRoute,invoicePortfolioSql} from "../src/integrations/invoice-portfolio.ts";
import {invoiceInboxRoute} from "../src/integrations/invoice-inbox.ts";

const origin="https://app.test";
const source={establishment:"001",pointOfSale:"002"};
const common={...source,issuerTaxId:"TEST-001",currency:"USD",invoiceId:"invoice-A",date:"2024-01-01"};
const issue={...common,eventId:"issue",kind:"issued",version:1,number:"001-002-0001",dueDate:"2024-02-29",
  baseMinor:"10000",taxMinor:"1500",amountMinor:"11500"};
const lines=[{method:"cash",amountMinor:"6000"}];
const payment={...common,eventId:"payment",kind:"paid",version:2,paymentId:"p",date:"2024-02-01",amountMinor:"6000",lines};
const credit={...common,eventId:"credit",kind:"credit",version:3,creditId:"c",date:"2024-03-02",
  baseMinor:"5000",taxMinor:"750",amountMinor:"5750"};
const cancel={...common,eventId:"void",kind:"voided",version:4,date:"2024-03-03"};
const refund={...common,eventId:"refund",kind:"refunded",version:5,paymentId:"p",refundId:"r",date:"2024-03-04",amountMinor:"6000",lines};

async function setup(){
  const {sql}=await fixture();
  const db=adapter(sql);
  sql.exec(`INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
    ('home','entity','Local','PE','TEST-001'),('away','entity','Other','PE','TEST-001');
    UPDATE books SET legal_entity_id='entity' WHERE id='one';`);
  async function read(date="2024-03-10",extra="",user="a",book="one",method="GET"){
    const path=origin+"/api/v1/books/"+book+"/invoice-portfolio?familyId=home&asOf="+date+extra;
    const result=await invoicePortfolioRoute(new Request(path,{method,headers:{cookie:"__Host-finansas_session="+user.repeat(64)}}),db,new Headers());
    assert.ok(result);
    return {status:result.status,...await result.json()};
  }
  async function importEvents(events:unknown[],key="key"){
    let previewHash;
    for(const step of ["/preview",""]){
      const path=origin+"/api/v1/books/one/invoice-inbox"+step+"?familyId=home";
      const result=await invoiceInboxRoute(new Request(path,{method:"POST",body:JSON.stringify({...source,events,previewHash}),
        headers:{origin,"content-type":"application/json","idempotency-key":key,cookie:"__Host-finansas_session="+"a".repeat(64)}}),db,new Headers());
      assert.ok(result);
      const data=await result.json();
      assert.ok(result.ok,JSON.stringify(data));
      previewHash=data.previewHash;
    }
  }
  return {sql,read,importEvents};
}

test("as-of portfolio reconstructs intra-batch history and separates overdue, due refunds and settled balances",async()=>{
  const {sql,read,importEvents}=await setup();
  try{
    await importEvents([issue,payment,credit,cancel,refund]);
    const changes=()=>sql.prepare("SELECT total_changes() n").get()?.n;
    const before=changes();
    assert.equal((await read("2023-12-31")).totals.invoiceCount,0);
    const jan=await read("2024-01-01");
    assert.deepEqual(jan.totals,{invoiceCount:1,dueMinor:"11500",overdueMinor:"0",refundDueMinor:"0"});
    assert.equal(jan.invoices[0].netCollectedMinor,"0");
    const feb=await read("2024-02-29","&state=pending");
    assert.equal(feb.invoices[0].dueMinor,"5500");
    assert.equal((await read("2024-02-29","&state=overdue")).invoices.length,0);
    const march=await read("2024-03-01","&state=overdue");
    assert.equal(march.totals.overdueMinor,"5500");
    assert.equal((await read("2024-03-02","&state=refund_due")).totals.refundDueMinor,"250");
    assert.equal((await read("2024-03-03")).totals.refundDueMinor,"6000");
    const end=await read("2024-03-04","&state=settled");
    assert.equal(end.invoices[0].netMinor,"0");
    assert.equal(end.invoices[0].netCollectedMinor,"0");
    assert.equal(end.reviewRequired,true);
    assert.equal(changes(),before);
  }finally{sql.close();}
});

test("manager access, no mutation, no cross-project reads and strict query validation",async()=>{
  const {sql,read,importEvents}=await setup();
  try{
    assert.equal((await read(undefined,"","x")).status,401);
    for(const actor of ["b","c"]) assert.equal((await read(undefined,"",actor)).status,404);
    assert.equal((await read(undefined,"","a","two")).code,"INBOX_HOLDER_REQUIRED");
    assert.equal((await read(undefined,"","a","one","POST")).status,405);
    assert.equal((await read("9999-12-31")).code,"FUTURE_DATE");
    assert.equal((await read("2023-02-29")).code,"INVALID_INPUT");
    for(const extra of ["&state=open","&asOf=2024-01-01","&offset=-1","&familyId=away","&holderId=x","&export=1&offset=25","&export=true"])
      assert.equal((await read(undefined,extra)).status,400);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b';UPDATE books SET legal_entity_id='entity' WHERE id='two'");
    await importEvents([issue]);
    assert.equal((await read(undefined,"","b")).totals.invoiceCount,1);
    assert.equal((await read(undefined,"","b","two")).totals.invoiceCount,0);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await read(undefined,"","b")).status,404);
    sql.exec("UPDATE legal_entities SET tax_identifier='CHANGED' WHERE family_id='home'");
    assert.equal((await read()).code,"INBOX_SCOPE_CHANGED");
  }finally{sql.close();}
});

test("totals include every matching invoice across pages, with a single consistent export",async()=>{
  const {sql,read,importEvents}=await setup();
  try{
    const events=Array.from({length:26},(_,n)=>({...issue,eventId:"e"+n,invoiceId:"i"+n,number:"n"+n}));
    await importEvents(events.slice(0,20),"first");
    await importEvents(events.slice(20),"second");
    const first=await read(),last=await read(undefined,"&offset=25");
    assert.equal(first.invoices.length,25);
    assert.equal(first.nextOffset,25);
    assert.equal(last.nextOffset,null);
    assert.equal(last.invoices.length,1);
    assert.equal(last.totals.dueMinor,"299000");
    assert.deepEqual(first.totals,last.totals);
    const exported=await read(undefined,"&export=1");
    assert.equal(exported.nextOffset,null);
    assert.deepEqual(exported.invoices,[...first.invoices,...last.invoices]);
    assert.equal(new Set(exported.invoices.map((r:{invoiceId:string})=>r.invoiceId)).size,26);
  }finally{sql.close();}
});

test("capacity checks block partial files and reports but allow smaller filtered exports",async()=>{
  const {sql,read,importEvents}=await setup();
  try{
    await importEvents([issue]);
    // Scale the immutable synthetic event log directly rather than exercising thousands of unrelated previews.
    const grow=sql.prepare(`WITH RECURSIVE seq(n) AS (SELECT ? UNION ALL SELECT n+1 FROM seq WHERE n<?)
      INSERT INTO invoice_inbox_events(family_id,book_id,legal_entity_id,batch_id,received_at,event_id,invoice_id,
        version,establishment,point_of_sale,event,projection)
      SELECT family_id,book_id,legal_entity_id,batch_id,received_at,'e'||n,'i'||n,version,establishment,point_of_sale,
        json_set(event,'$.eventId','e'||n,'$.invoiceId','i'||n,'$.number','n'||n),
        json_set(projection,'$.invoiceId','i'||n,'$.number','n'||n)
      FROM invoice_inbox_events CROSS JOIN seq WHERE event_id='issue'`);
    const token=await tokenHash("a".repeat(64));
    const exportRows=()=>sql.prepare(invoicePortfolioSql).all(token,Date.now(),"2024-03-10","all","home","one",500,0,500);
    grow.run(1,499);
    const rows=exportRows();
    assert.equal(rows.length,1);
    assert.equal(JSON.parse(String(rows[0].invoices)).length,500);
    assert.ok(Buffer.byteLength(JSON.stringify(rows))<70_000,"D1 repeats page metadata or document keys");
    assert.equal(rows[0].totalDue,"5750000");
    assert.equal((await read(undefined,"&export=1")).invoices.length,500);
    grow.run(500,500);
    assert.equal(exportRows()[0].invoices,null);
    const blocked=await read(undefined,"&export=1");
    assert.equal(blocked.code,"PORTFOLIO_EXPORT_CAPACITY");
    assert.equal(blocked.invoices,undefined);
    assert.equal((await read(undefined,"&export=1&state=settled")).invoices.length,0);
    assert.equal((await read()).totals.invoiceCount,501);
    grow.run(501,5000);
    assert.equal((await read()).code,"PORTFOLIO_CAPACITY");
  }finally{sql.close();}
});

test("mixed intra-batch and batch-end balances match the canonical projection at every cutoff",async()=>{
  const {sql,importEvents,read}=await setup();
  try{
    const scope={...source,enabled:true as const,familyId:"home",bookId:"one",legalEntityId:"entity",connectionId:"manual",
      currency:"USD",issuerTaxId:"TEST-001",today:"2024-03-10"};
    const events=[issue,payment,credit,cancel,refund];
    await importEvents([payment,issue],"issue-paid");
    await importEvents([credit],"adjustment");
    await importEvents([refund,cancel],"cancel-refund");
    for(const [index,event] of events.entries()){
      const expected=projectInvoiceBatch(scope,events.slice(0,index+1)).invoices[0];
      const result=await read(event.date,"&export=1");
      assert.equal(result.status,200);
      assert.deepEqual(result.invoices,[{
        invoiceId:expected.invoiceId,number:expected.number,establishment:source.establishment,pointOfSale:source.pointOfSale,
        date:expected.date,dueDate:expected.dueDate,state:["pending","pending","refund_due","refund_due","settled"][index],
        netMinor:expected.netMinor,netCollectedMinor:expected.netCollectedMinor,dueMinor:expected.dueMinor,refundDueMinor:expected.refundDueMinor
      }]);
    }
  }finally{sql.close();}
});
