import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {fiscalWorkpaperRoute,fiscalWorkpaperSql} from "../src/fiscal-workpaper.ts";
import {invoiceInboxRoute} from "../src/integrations/invoice-inbox.ts";
import {financeEventRoute} from "../src/finance-events.ts";

const origin="https://app.test";
const issuerTaxId="0123456789001";
async function setup(){
  const {sql,call}=await fixture();
  const db=adapter(sql);
  sql.exec(`
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
      ('home','ec','Example','EC','0123456789001'),('home','other','Other','EC','0123456789002'),
      ('away','ec','External','EC','0123456789001'),('home','pe','Peru','PE','12345'),
      ('home','missing','Missing','EC',NULL);
    UPDATE books SET legal_entity_id='ec' WHERE id='one';
    UPDATE books SET legal_entity_id='other' WHERE id='two';
  `);
  async function read(month="2024-01",user="a",entity="ec",method="GET"){
    const request=new Request(origin+"/api/v1/families/home/legal-entities/"+entity+"/fiscal-workpaper?month="+month,
      {method,headers:{cookie:"__Host-finansas_session="+user.repeat(64)}});
    const res=await fiscalWorkpaperRoute(request,db,new Headers());
    assert.ok(res);
    return {status:res.status,...await res.json()};
  }
  async function post(path:string,body:unknown,key:string){
    const route=path.startsWith("invoice")?invoiceInboxRoute:financeEventRoute;
    const res=await route(new Request(origin+"/api/v1/books/one/"+path+"?familyId=home",{
      method:"POST",headers:{origin,cookie:"__Host-finansas_session="+"a".repeat(64),
      "content-type":"application/json","idempotency-key":key},body:JSON.stringify(body),
    }),db,new Headers());
    assert.ok(res);
    const data=await res.json();
    assert.ok(res.ok,JSON.stringify(data));
    return data;
  }
  return {sql,call,read,post};
}

test("Ecuador worksheet scopes by family, holder and active manager, validates month and rejects writes",async()=>{
  const {sql,read}=await setup();
  try{
    assert.equal((await read(undefined,"x")).status,401);
    for(const user of ["b","c"]) assert.equal((await read(undefined,user)).status,404);
    for(const month of ["2024-13","2024-2","2024-01&month=2024-01",""]) assert.equal((await read(month)).code,"INVALID_MONTH");
    assert.equal((await read(undefined,"a","ec","POST")).status,405);
    assert.equal((await read(undefined,"a","pe")).code,"ECUADOR_ONLY");
    assert.equal((await read(undefined,"a","missing")).code,"RUC_REQUIRED");
    assert.equal((await read(undefined,"a","absent")).status,404);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    const result=await read(undefined,"b");
    assert.equal(result.holder.name,"Example");
    assert.deepEqual(result.projects.map((row:{bookId:string})=>row.bookId),["one"]);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await read(undefined,"b")).status,404);
  }finally{sql.close();}
});

test("signed entries, split payment and financing interest count once, excluding principal and separating currencies",async()=>{
  const {sql,read,call,post}=await setup();
  try{
    sql.exec(`
      INSERT INTO books(family_id,id,kind,name,currency,time_zone,legal_entity_id) VALUES
        ('home','mx','project','MX','MXN','UTC','ec'),('home','usd','project','US','USD','UTC','ec');
      UPDATE books SET archived_at=1 WHERE id='usd';
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
        ('home','one','second','Second','cash'),('home','one','sales','Sales','income');`);
    const add=sql.prepare(`INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,
      amount_minor,kind,cash_account_id,category_account_id,idempotency_key,request_hash,payment_lines,reversal_of_entry_id,reversal_reason)
      VALUES('home','one',?,'a',?,1,'USD',1400,?,'cash','sales',?,'hash',?,?,?)`);
    const split=JSON.stringify([{accountId:"cash",method:"cash",amountMinor:"900"},
      {accountId:"second",method:"transfer",amountMinor:"500"}]);
    add.run("a1","2024-01-01","income","a1",split,null,null);
    add.run("a2","2024-02-29","expense","a2",split,"a1","Wrong amount");
    const {body:{id}}=await call("finance/contracts","POST",{currency:"USD",kind:"borrowed",name:"Equipment",
      counterparty:"Bank",startDate:"2024-01-01",limitMinor:"100000"});
    const path="finance/contracts/"+id+"/events";
    const common={currency:"USD",effectiveDate:"2024-01-12",reason:"Historical event",cashId:"cash",method:"transfer"};
    await post(path,{...common,sequence:1,operation:"disbursement",principalMinor:"100000"},"p");
    await post(path,{...common,sequence:2,operation:"payment",principalMinor:"10000",interestMinor:"1000",interestId:"expense"},"q");
    const result=await read();
    assert.ok(result.warnings.includes("NON_USD")&&result.warnings.includes("ARCHIVED_PROJECTS"));
    assert.equal(result.totals.length,2);
    const usd=result.totals[1];
    assert.equal(usd.currency,"USD");
    assert.equal(usd.bookCount,2);
    assert.equal(usd.incomeMinor,"1400");
    assert.equal(usd.expenseMinor,"1000");
    assert.equal(usd.netMinor,"400");
    assert.equal((await read("2024-02")).totals[1].incomeMinor,"-1400");
    assert.equal((await read("2024-03")).totals[1].netMinor,"0");
  }finally{sql.close();}
});

test("document events have their own date, credits reduce the subsequent cancellation, and refunds stay separate",async()=>{
  const {sql,read,post}=await setup();
  try{
    const source={establishment:"001",pointOfSale:"002"};
    const common={...source,issuerTaxId,currency:"USD",invoiceId:"invoice-A",date:"2024-02-01"};
    const lines=[{method:"transfer",amountMinor:"6000"}];
    const body={...source,events:[
      {...common,eventId:"issue",kind:"issued",version:1,number:"001-002-0001",date:"2024-01-31",
        baseMinor:"10000",taxMinor:"1500",amountMinor:"11500",dueDate:"2024-03-31"},
      {...common,eventId:"payment",kind:"paid",version:2,paymentId:"pay-1",amountMinor:"6000",lines},
      {...common,eventId:"adjust",kind:"credit",version:3,creditId:"adj-1",baseMinor:"5000",taxMinor:"750",amountMinor:"5750"},
      {...common,eventId:"cancel",kind:"voided",version:4,date:"2024-02-29"},
      {...common,eventId:"return",kind:"refunded",version:5,date:"2024-03-01",paymentId:"pay-1",refundId:"r1",amountMinor:"6000",lines},
    ]};
    const {previewHash}=await post("invoice-inbox/preview",body,"inbox");
    await post("invoice-inbox",{...body,previewHash},"inbox");
    const changes=()=>sql.prepare("SELECT total_changes() n").get()?.n;
    const before=changes();
    const jan=(await read()).totals[0],feb=(await read("2024-02")).totals[0],mar=(await read("2024-03")).totals[0];
    assert.equal(changes(),before);
    assert.equal(jan.invoiceCount,1);
    assert.equal(jan.issuedMinor,"11500");
    assert.deepEqual(jan.taxBreakdown,{issuedBaseMinor:"10000",issuedTaxMinor:"1500",creditedBaseMinor:"0",creditedTaxMinor:"0",
      voidedBaseMinor:"0",voidedTaxMinor:"0",documentBaseNetMinor:"10000",documentTaxNetMinor:"1500"});
    assert.equal(jan.netMinor,"0");
    assert.equal(feb.creditedMinor,"5750");
    assert.equal(feb.voidedMinor,"5750");
    assert.equal(feb.collectedMinor,"6000");
    assert.deepEqual(feb.collectionsByMethod.map((row:{method:string;amountMinor:string})=>[row.method,row.amountMinor] as const)
      .filter(([,amount]:readonly [string,string])=>amount!=="0"),[["transfer","6000"]]);
    assert.equal(feb.documentNetMinor,"-11500");
    assert.deepEqual(feb.taxBreakdown,{issuedBaseMinor:"0",issuedTaxMinor:"0",creditedBaseMinor:"5000",creditedTaxMinor:"750",
      voidedBaseMinor:"5000",voidedTaxMinor:"750",documentBaseNetMinor:"-10000",documentTaxNetMinor:"-1500"});
    assert.equal(feb.netMinor,"0");
    assert.equal(mar.refundedMinor,"6000");
    assert.deepEqual(mar.refundsByMethod.map((row:{method:string;amountMinor:string})=>[row.method,row.amountMinor] as const)
      .filter(([,amount]:readonly [string,string])=>amount!=="0"),[["transfer","6000"]]);
    assert.equal(mar.documentNetMinor,"0");
  }finally{sql.close();}
});

test("document base and tax reconcile by event date; old missing values stay unavailable and malformed values fail closed",async()=>{
  const {sql,read,post}=await setup();
  try{
    const source={establishment:"001",pointOfSale:"002"};
    const common={...source,issuerTaxId,currency:"USD",date:"2024-05-01"};
    const body={...source,events:[{...common,eventId:"tax-issue",invoiceId:"tax-doc",kind:"issued",version:1,
      number:"001-002-0001",baseMinor:"17000",taxMinor:"3000",amountMinor:"20000",dueDate:"2024-05-31"}]};
    const preview=await post("invoice-inbox/preview",body,"tax-preview");
    await post("invoice-inbox",{...body,previewHash:preview.previewHash},"tax-issue");
    const current=(await read("2024-05")).totals[0];
    assert.deepEqual(current.taxBreakdown,{issuedBaseMinor:"17000",issuedTaxMinor:"3000",creditedBaseMinor:"0",creditedTaxMinor:"0",
      voidedBaseMinor:"0",voidedTaxMinor:"0",documentBaseNetMinor:"17000",documentTaxNetMinor:"3000"});

    const batch=sql.prepare("SELECT id FROM invoice_inbox_batches WHERE idempotency_key='tax-issue'").get() as {id:string};
    const addHistorical=sql.prepare(`INSERT INTO invoice_inbox_events
      (family_id,book_id,legal_entity_id,batch_id,received_at,event_id,invoice_id,version,establishment,point_of_sale,event,projection)
      VALUES('home','one','ec',?,1,?,?,1,'001','002',?,NULL)`);
    addHistorical.run(batch.id,"legacy-tax","legacy-tax",JSON.stringify({...common,eventId:"legacy-tax",invoiceId:"legacy-tax",
      kind:"issued",version:1,number:"001-002-0003",amountMinor:"500",dueDate:"2024-05-31"}));
    const old=(await read("2024-05")).projects.find((row:{bookId:string})=>row.bookId==="one");
    assert.ok(old);
    assert.equal(old.taxBreakdown,null,"older document without both source fields is visibly unavailable");

    addHistorical.run(batch.id,"partial-tax","partial-tax",JSON.stringify({...common,eventId:"partial-tax",invoiceId:"partial-tax",
      kind:"issued",version:1,number:"001-002-0004",baseMinor:"100",amountMinor:"100",dueDate:"2024-05-31"}));
    const partial=await read("2024-05");
    assert.equal(partial.status,409,"a document with only one of the source fields fails closed");
    assert.equal(partial.code,"FISCAL_DOCUMENT_CHANGED");

    addHistorical.run(batch.id,"bad-tax","bad-tax",JSON.stringify({...common,eventId:"bad-tax",invoiceId:"bad-tax",
      kind:"issued",version:1,number:"001-002-0005",baseMinor:"17000",taxMinor:"2999",amountMinor:"20000",dueDate:"2024-05-31"}));
    const rejected=await read("2024-05");
    assert.equal(rejected.status,409);
    assert.equal(rejected.code,"FISCAL_DOCUMENT_CHANGED");
  }finally{sql.close();}
});

test("settlement method details reconcile by currency, keep legacy amounts unclassified and reject inconsistent lines",async()=>{
  const {sql,read,post}=await setup();
  try{
    const source={establishment:"001",pointOfSale:"002"};
    const common={...source,issuerTaxId,currency:"USD",date:"2024-04-01"};
    const issue=async(invoiceId:string,eventId:string,number:string)=>{
      const body={...source,events:[{...common,invoiceId,eventId,kind:"issued",version:1,number,
        baseMinor:"900",taxMinor:"100",amountMinor:"1000",dueDate:"2024-04-30"}],
      };
      const key=`issue-${invoiceId}`;
      const preview=await post("invoice-inbox/preview",body,key+"-preview");
      return post("invoice-inbox",{...body,previewHash:preview.previewHash},key);
    };
    await issue("mixed","mixed-issue","001-002-0010");
    const mixedBatch=sql.prepare("SELECT id FROM invoice_inbox_batches WHERE family_id='home' AND book_id='one' AND idempotency_key='issue-mixed'").get() as {id:string};
    const addHistoricalEvent=sql.prepare(`INSERT INTO invoice_inbox_events
      (family_id,book_id,legal_entity_id,batch_id,received_at,event_id,invoice_id,version,establishment,point_of_sale,event,projection)
      VALUES('home','one','ec',?,1,?,?,2,'001','002',?,NULL)`);
    addHistoricalEvent.run(mixedBatch.id,"mixed-paid","mixed",JSON.stringify({...common,eventId:"mixed-paid",invoiceId:"mixed",version:2,
      kind:"paid",paymentId:"mixed-pay",amountMinor:"1000",lines:[
        {method:"cash",amountMinor:"250"},{method:"transfer",amountMinor:"500"},{method:"credit_card",amountMinor:"250"},
      ]}));
    const report=await read("2024-04");
    assert.equal(report.status,200);
    const project=report.projects.find((row:{bookId:string})=>row.bookId==="one");
    assert.ok(project);
    assert.equal(project.collectedMinor,"1000");
    assert.deepEqual(project.collectionsByMethod.map((row:{method:string;amountMinor:string})=>[row.method,row.amountMinor] as const)
      .filter(([,amount]:readonly [string,string])=>amount!=="0"),[["cash","250"],["transfer","500"],["credit_card","250"]]);
    assert.deepEqual(report.totals[0].collectionsByMethod,project.collectionsByMethod);
    for(const privateValue of ["mixed-pay","mixed-paid","mixed-issue","paymentId","eventId","invoiceId"])
      assert.equal(JSON.stringify(report).includes(privateValue),false,`report exposed internal invoice data ${privateValue}`);

    await issue("legacy","legacy-issue","001-002-0011");
    const legacyBatch=sql.prepare("SELECT id FROM invoice_inbox_batches WHERE family_id='home' AND book_id='one' AND idempotency_key='issue-legacy'").get() as {id:string};
    addHistoricalEvent.run(legacyBatch.id,"legacy-paid","legacy",JSON.stringify({...common,eventId:"legacy-paid",invoiceId:"legacy",version:2,
      kind:"paid",paymentId:"legacy-pay",amountMinor:"321"}));
    const legacyReport=await read("2024-04");
    assert.equal(legacyReport.status,200);
    const legacyProject=legacyReport.projects.find((row:{bookId:string})=>row.bookId==="one");
    assert.ok(legacyProject);
    assert.equal(legacyProject.collectedMinor,"1321");
    assert.equal(legacyProject.collectionsByMethod.find((row:{method:string})=>row.method==="unclassified")?.amountMinor,"321");
    assert.equal(legacyProject.collectionsByMethod.reduce((sum:bigint,row:{amountMinor:string})=>sum+BigInt(row.amountMinor),0n),1321n);

    await issue("bad","bad-issue","001-002-0012");
    const badBatch=sql.prepare("SELECT id FROM invoice_inbox_batches WHERE family_id='home' AND book_id='one' AND idempotency_key='issue-bad'").get() as {id:string};
    addHistoricalEvent.run(badBatch.id,"bad-paid","bad",JSON.stringify({...common,eventId:"bad-paid",invoiceId:"bad",version:2,
      kind:"paid",paymentId:"bad-pay",amountMinor:"500",lines:[{method:"cash",amountMinor:"499"}]}));
    const rejected=await read("2024-04");
    assert.equal(rejected.status,409);
    assert.equal(rejected.code,"FISCAL_SETTLEMENT_CHANGED");
    await issue("bad-shape","bad-shape-issue","001-002-0013");
    const shapeBatch=sql.prepare("SELECT id FROM invoice_inbox_batches WHERE family_id='home' AND book_id='one' AND idempotency_key='issue-bad-shape'").get() as {id:string};
    addHistoricalEvent.run(shapeBatch.id,"bad-shape-paid","bad-shape",JSON.stringify({...common,eventId:"bad-shape-paid",invoiceId:"bad-shape",version:2,
      kind:"paid",paymentId:"bad-shape-pay",amountMinor:"500",lines:["not-an-object"]}));
    const malformed=await read("2024-04");
    assert.equal(malformed.status,409,"malformed stored lines fail closed instead of breaking the query");
    assert.equal(malformed.code,"FISCAL_SETTLEMENT_CHANGED");
  }finally{sql.close();}
});

test("date-indexed paths, empty scope and capacity stop without partial totals",async()=>{
  const {sql,read}=await setup();
  try{
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+fiscalWorkpaperSql).all().map(r=>r.detail).join("\n");
    assert.match(plan,/journal_by_date/);
    assert.match(plan,/finance_by_date/);
    sql.exec("UPDATE books SET legal_entity_id=NULL WHERE id='one'");
    assert.ok((await read()).warnings.includes("NO_PROJECTS"));
    sql.exec(`WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<101)
      INSERT INTO books(family_id,id,kind,name,currency,time_zone,legal_entity_id)
      SELECT 'home','n'||n,'project','Project '||n,'USD','UTC','ec' FROM seq`);
    const result=await read();
    assert.equal(result.code,"FISCAL_CAPACITY");
    assert.equal(result.totals,undefined);
  }finally{sql.close();}
});
