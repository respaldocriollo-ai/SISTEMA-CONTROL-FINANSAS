import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {invoiceConnectorRoute,type InvoiceConnectorEnvironment} from "../src/integrations/invoice-connector.ts";
import {invoiceInboxRoute} from "../src/integrations/invoice-inbox.ts";
import {createHmac,randomBytes} from "node:crypto";

const source={establishment:"001",pointOfSale:"002"};
const common={...source,issuerTaxId:"TEST-001",currency:"USD",invoiceId:"invoice-A",date:"2024-02-28"};
const issued={...common,eventId:"issue",kind:"issued",version:1,number:"001-002-0001",
  baseMinor:"10000",taxMinor:"1500",amountMinor:"11500",dueDate:"2024-03-31",fiscalKey:"synthetic-key"};
const paid={...common,eventId:"payment",kind:"paid",version:2,paymentId:"pay-1",amountMinor:"6000",
  lines:[{method:"transfer",amountMinor:"5000"},{method:"cash",amountMinor:"1000"}]};
const credit={...common,eventId:"adjust",kind:"credit",version:3,creditId:"adj-1",
  baseMinor:"5000",taxMinor:"750",amountMinor:"5750"};
const refund={...common,eventId:"return",kind:"refunded",version:4,refundId:"r1",paymentId:"pay-1",
  amountMinor:"250",lines:[{method:"cash",amountMinor:"250"}]};
const origin="https://app.test";
const hook="/api/v1/integrations/invoices/v1";
const all=[issued,paid,credit,refund];
const extra=(i:number)=>({...issued,invoiceId:"i"+i,eventId:"e"+i,number:"num"+i,fiscalKey:"f"+i});
async function setup() {
  const {sql}=await fixture();
  sql.exec(`INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
    ('home','entity','Local','EC','TEST-001'),('away','entity','Other','EC','TEST-001'),
    ('home','another','Local2','EC','TEST-002');
    UPDATE books SET legal_entity_id='entity';
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)`);
  const db=adapter(sql);
  const assignmentId=sql.prepare("SELECT id FROM book_legal_entity_events WHERE family_id='home' AND book_id='one'").get()!.id;
  const scope={connectionId:"cx",familyId:"home",bookId:"one",legalEntityId:"entity",assignmentId,
    issuerTaxId:"TEST-001",currency:"USD",...source};
  const secret=randomBytes(32);
  const env={INVOICE_CONNECTOR_ENABLED:"true",INVOICE_CONNECTOR_SECRET:secret.toString("hex"),
    INVOICE_CONNECTOR_SCOPE:JSON.stringify(scope)};
  async function send(req:Request,config:InvoiceConnectorEnvironment=env,inbox=false){
    const headers=new Headers({"cache-control":"no-store"});
    const response=inbox?await invoiceInboxRoute(req,db,headers):await invoiceConnectorRoute(req,db,headers,config);
    assert.ok(response);
    assert.equal(response.headers.get("cache-control"),"no-store");
    return {status:response.status,body:await response.json()};
  }
  async function webhook(events:unknown=all,delivery="d1",options:{env?:InvoiceConnectorEnvironment;skew?:number;
    raw?:string;change?:string;headers?:Record<string,string>;path?:string}={}){
    const body=options.raw??JSON.stringify({events});
    const stamp=Math.floor(Date.now()/1000)+(options.skew??0);
    const signature=createHmac("sha256",secret).update(stamp+"."+delivery+"."+body).digest("hex");
    return send(new Request(origin+(options.path??hook),{method:"POST",body:options.change??body,
      headers:{"content-type":"application/json","x-invoice-timestamp":String(stamp),"x-invoice-delivery":delivery,
        "x-invoice-signature":"v1="+signature,...options.headers}}),options.env);
  }
  async function manage(input?:unknown,key="review",options:{family?:string;book?:string;user?:string;env?:InvoiceConnectorEnvironment;
    offset?:string;origin?:string;inbox?:string}={}){
    const {family="home",book="one",user="a",offset="0",inbox}=options;
    const path="/api/v1/books/"+book+"/"+(inbox??"invoice-deliveries")+"?familyId="+family+"&offset="+offset;
    return send(new Request(origin+path,{method:input?"POST":"GET",body:JSON.stringify(input),
      headers:{"content-type":"application/json","idempotency-key":key,origin:options.origin??origin,
        cookie:"__Host-finansas_session="+user.repeat(64)}}),options.env,!!inbox);
  }
  async function confirm(events:unknown[],key="import") {
    const data={...source,events};
    const preview=await manage(data,key,{inbox:"invoice-inbox/preview"});
    assert.equal(preview.status,200,JSON.stringify(preview.body));
    const saved=await manage({...data,previewHash:preview.body.previewHash},key,{inbox:"invoice-inbox"});
    assert.equal(saved.status,201,JSON.stringify(saved.body));
  }
  const count=(table:string)=>sql.prepare("SELECT COUNT(*) n FROM "+table).get()!.n;
  return {sql,webhook,manage,confirm,count,scope,env};
}

test("a signed delivery is isolated until the existing manual flow imports every identical event",async()=>{
  const {sql,webhook,manage,count,confirm}=await setup();
  try {
    const accepted=await webhook();
    assert.deepEqual(accepted,{status:202,body:{accepted:true}});
    assert.equal(count("invoice_inbox_batches"),0);
    assert.equal(count("journal_entries"),0);
    const list=(await manage()).body;
    assert.equal(list.enabled,true);
    assert.equal(list.pending.length,1);
    const {id,events,receivedAt,...meta}=list.pending[0];
    assert.equal(typeof receivedAt,"number");
    assert.deepEqual(meta,source);
    assert.equal(events.length,4);
    const action={id,action:"confirmed"};
    assert.equal((await manage(action)).body.code,"DELIVERY_NOT_IMPORTED");
    await confirm([issued]);
    assert.equal((await manage(action)).body.code,"DELIVERY_NOT_IMPORTED");
    await confirm(events,"import2");
    const receipt=await manage(action);
    assert.deepEqual(receipt,{status:201,body:action});
    assert.deepEqual(await manage(action),receipt);
    assert.equal((await manage({...action,action:"discarded"})).body.code,"IDEMPOTENCY_CONFLICT");
    assert.equal((await manage(action,"other")).body.code,"DELIVERY_CONFLICT");
    assert.deepEqual(await webhook(),accepted);
    assert.deepEqual(await webhook([...all].reverse(),"another"),accepted);
    assert.equal((await manage()).body.pending.length,0);
    assert.equal(count("invoice_delivery_queue"),0);
    assert.equal(count("invoice_delivery_claims"),0);
    assert.equal(count("invoice_delivery_reviews"),1);
    assert.equal(count("invoice_inbox_events"),4);
    assert.equal(count("journal_entries"),0);
    assert.throws(()=>sql.exec("DELETE FROM invoice_deliveries"),/IMMUTABLE_DELIVERY/);
    assert.throws(()=>sql.exec("UPDATE invoice_delivery_reviews SET action='discarded'"),/IMMUTABLE_DELIVERY/);
  } finally {sql.close();}
});

test("connector stays off unless fully scoped, checks HMAC against untouched bytes before writes",async()=>{
  const {sql,webhook,manage,count,env,scope}=await setup();
  try {
    for(const bad of [{},{...env,INVOICE_CONNECTOR_ENABLED:"false"},{...env,INVOICE_CONNECTOR_SECRET:"short"},
      {...env,INVOICE_CONNECTOR_SCOPE:"not-json"},...[{assignmentId:"old"},{familyId:"away"},{bookId:"two"},
        {legalEntityId:"another"},{issuerTaxId:"other"},{currency:"MXN"},{pointOfSale:""},{extra:true}]
        .map(patch=>({...env,INVOICE_CONNECTOR_SCOPE:JSON.stringify({...scope,...patch})}))]){
      assert.equal((await webhook(all,"d",{env:bad})).status,404);
      assert.equal((await manage(undefined,"k",{env:bad})).body.enabled,false);
    }
    const invalid:Parameters<typeof webhook>[2][]=[{skew:-302},{skew:302},{change:" "+JSON.stringify({events:all})},
      {headers:{"x-invoice-delivery":"changed"}},{headers:{"x-invoice-signature":"v1="+"0".repeat(64)}},
      {headers:{"x-invoice-signature":""}},{headers:{"x-invoice-timestamp":"1"}}];
    for(const option of invalid){
      const rejected=await webhook(all,"delivery",option);
      assert.equal(rejected.status,401);
      assert.equal(rejected.body.code,"INVALID_SIGNATURE");
    }
    assert.equal((await webhook(all,"d",{raw:"x".repeat(16385)})).status,413);
    assert.equal((await webhook(all,"d",{path:hook+"?secret=x"})).status,400);
    assert.equal((await webhook(all,"d",{headers:{"content-type":"text/plain"}})).status,400);
    for(const raw of ["{","[]","null",'{"events":[]}','{"events":[],"note":"confidential"}',
      JSON.stringify({events:all,bookId:"elsewhere"}),JSON.stringify({events:Array(11).fill(issued)})])
      assert.equal((await webhook(all,"d",{raw})).status,400);
    for(const events of [[{...issued,client:"confidential"}],[{...issued,note:"confidential"}],[paid],
      [issued,issued],[issued,{...paid,amountMinor:"0"}],[{...issued,date:"2099-01-01"}],
      [{...issued,issuerTaxId:"wrong"}],[{...issued,currency:"PEN"}],[{...issued,pointOfSale:"other"}]]){
      const failed=await webhook(events);
      assert.equal(failed.status,422);
      assert.doesNotMatch(JSON.stringify(failed.body),/confidential|issue|invoice-A|TEST-001/);
    }
    assert.equal(count("invoice_deliveries"),0);
  } finally {sql.close();}
});

test("role and assignment checks apply on every review and replay; an unrelated project cannot list data",async()=>{
  const {sql,webhook,manage,count}=await setup();
  try {
    await webhook();
    const action={id:(await manage()).body.pending[0].id,action:"discarded"};
    for(const user of ["b","c","x"]) {
      assert.equal((await manage(undefined,"k",{user})).status,user==="x"?401:404);
      assert.equal((await manage(action,"k",{user})).status,user==="x"?401:404);
    }
    for(const options of [{user:"c",family:"away"},{book:"two"}]){
      assert.equal((await manage(undefined,"k",options)).body.enabled,false);
      assert.equal((await manage(action,"k",options)).status,404);
    }
    assert.equal((await manage(action,"k",{origin:"https://elsewhere.test"})).status,403);
    assert.equal((await manage(action,"")).status,400);
    assert.equal((await manage({...action,secret:true})).status,400);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    const reviews=await Promise.all([manage(action,"a",{user:"b"}),manage(action,"b",{user:"b"})]);
    assert.deepEqual(reviews.map(r=>r.status).sort(),[201,409]);
    assert.equal(count("invoice_inbox_batches"),0);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await manage(action,"a",{user:"b"})).status,404);
    sql.exec(`UPDATE books SET legal_entity_id='another' WHERE family_id='home' AND id='one';
      UPDATE books SET legal_entity_id='entity' WHERE family_id='home' AND id='one'`);
    assert.equal((await manage()).body.enabled,false);
    assert.equal((await manage(action)).status,404);
    assert.equal((await webhook()).status,404);
  } finally {sql.close();}
});

test("normalized fingerprints reserve aliases, prevent conflicting pending claims and reject mismatched imports",async()=>{
  const {sql,webhook,manage,confirm,count}=await setup();
  try {
    const same=await Promise.all([webhook([issued]),webhook([issued]),webhook([issued],"alias")]);
    assert.deepEqual(same.map(v=>v.status),[202,202,202]);
    assert.equal(count("invoice_deliveries"),2);
    assert.equal(count("invoice_delivery_queue"),1);
    assert.equal((await webhook([extra(1)],"alias")).status,409);
    assert.equal((await webhook([extra(1)])).status,409);
    assert.equal((await webhook([issued,paid],"other")).status,409);
    const id=(await manage()).body.pending[0].id;
    await confirm([{...issued,number:"DIFFERENT"}]);
    assert.equal((await manage({id,action:"confirmed"})).body.code,"DELIVERY_NOT_IMPORTED");
    assert.equal((await manage({id,action:"discarded"})).status,201);
    assert.equal((await webhook([{...extra(2),fiscalKey:issued.fiscalKey}],"fiscal")).status,409);
    assert.equal((await webhook([{...extra(2),number:"DIFFERENT"}],"number")).status,409);
    assert.equal((await webhook([{...extra(2),eventId:issued.eventId}],"same-id")).status,409);
    assert.equal((await webhook([paid],"next-payment")).status,202);
    assert.equal(count("invoice_delivery_queue"),1);
    assert.equal(count("invoice_deliveries"),3);
  } finally {sql.close();}
});

test("pagination, backlog and receipt rate are bounded and rejected writes are atomic",async()=>{
  const {sql,webhook,manage,count}=await setup();
  try {
    for(let i=0;i<50;i++) assert.equal((await webhook([extra(i)],"d"+i)).status,202);
    const page=(await manage()).body;
    assert.equal(page.nextOffset,5);
    assert.equal(page.pending.length,5);
    const last=(await manage(undefined,"k",{offset:"45"})).body;
    assert.equal(last.nextOffset,null);
    assert.equal(last.pending.length,5);
    assert.equal((await webhook([extra(50)],"full")).status,429);
    assert.equal(count("invoice_delivery_queue"),50);
    for(let i=0;i<10;i++) assert.equal((await webhook([extra(i)],"other"+i)).status,202);
    assert.equal((await webhook([extra(1)],"limited")).status,429);
    assert.equal((await webhook([extra(0)],"d0")).status,202);
    assert.equal(count("invoice_deliveries"),60);
  } finally {sql.close();}
});

test("a gap is distinct from a permanent error and a retry succeeds only after predecessor import",async()=>{
  const {sql,webhook,manage,count,confirm}=await setup();
  try {
    const later=[refund,credit,extra(5)];
    const gap=async()=>{
      const result=await webhook(later,"delayed");
      assert.deepEqual(result,{status:422,body:{code:"DELIVERY_SEQUENCE_PENDING",requestId:null}});
    };
    await gap();
    assert.equal(count("invoice_deliveries"),0);
    assert.equal((await webhook([issued],"first")).status,202);
    await gap();
    await confirm([issued],"first");
    await gap();
    assert.equal((await webhook([paid],"second")).status,202);
    await gap();
    assert.equal(count("invoice_deliveries"),2);
    assert.equal(count("invoice_delivery_claims"),2);
    assert.equal(count("invoice_inbox_events"),1);
    await confirm([paid],"second");
    const result=await Promise.all([webhook(later,"delayed"),webhook([...later].reverse(),"delayed",{skew:1})]);
    assert.deepEqual(result.map(v=>v.status),[202,202]);
    assert.equal(count("invoice_deliveries"),3);
    assert.equal(count("invoice_delivery_queue"),3);
    assert.equal(count("invoice_delivery_claims"),5);
    assert.equal((await webhook([extra(5)],"delayed")).status,409);
    const pending=(await manage()).body.pending.find((item:{events:unknown[]})=>item.events.length===3);
    await confirm(pending.events,"delayed");
    assert.equal((await manage({id:pending.id,action:"confirmed"})).status,201);
    assert.equal((await webhook(later,"delayed")).status,202);
    assert.equal(count("invoice_delivery_queue"),2);
    assert.equal(count("invoice_inbox_events"),5);
    assert.equal(count("journal_entries"),0);
    assert.equal((await webhook([{...extra(6),amountMinor:"1"}],"bad")).body.code,"INVALID_DELIVERY");
  } finally {sql.close();}
});

test("a predecessor in another family cannot fill a gap or acknowledge that family's queue",async()=>{
  const {sql,webhook,manage,count,confirm,scope,env}=await setup();
  try {
    const assignmentId=sql.prepare("SELECT id FROM book_legal_entity_events WHERE family_id='away' AND book_id='one'").get()!.id;
    const other={...env,INVOICE_CONNECTOR_SCOPE:JSON.stringify({...scope,assignmentId,familyId:"away"})};
    const actor={user:"c",family:"away",env:other};
    await confirm([issued],"home");
    assert.equal((await webhook([paid],"same")).status,202);
    const home=(await manage()).body.pending[0];
    assert.equal((await webhook([paid],"same",{env:other})).body.code,"DELIVERY_SEQUENCE_PENDING");
    assert.equal((await manage(undefined,"read",actor)).body.pending.length,0);
    assert.equal((await manage({id:home.id,action:"discarded"},"discard",actor)).status,409);
    assert.equal((await webhook([issued],"same",{env:other})).status,202);
    const away=(await manage(undefined,"read",actor)).body.pending;
    assert.equal(away.length,1);
    assert.equal(away[0].events[0].kind,"issued");
    assert.notEqual(away[0].id,home.id);
    assert.equal((await manage({id:away[0].id,action:"confirmed"},"confirm",actor)).body.code,"DELIVERY_NOT_IMPORTED");
    assert.equal((await manage({id:away[0].id,action:"discarded"},"discard",actor)).status,201);
    assert.deepEqual((await manage()).body.pending,[home]);
    assert.equal(count("journal_entries"),0);
  } finally {sql.close();}
});

test("cumulative provider batches reserve only new events but retries bind the whole receipt",async()=>{
  const {sql,webhook,manage,confirm,count}=await setup();
  try {
    await webhook([issued],"source");
    const source=(await manage()).body.pending[0];
    // A queued issue is not confirmed history. Reject the entire overlapping delivery.
    const cumulative=[credit,issued,paid];
    assert.equal((await webhook(cumulative,"cumulative")).status,409);
    assert.equal(count("invoice_deliveries"),1);
    await confirm([issued],"source");
    const accepted=await webhook(cumulative,"cumulative");
    assert.equal(accepted.status,202);
    assert.deepEqual(await webhook([...cumulative].reverse(),"cumulative"),accepted);
    assert.deepEqual(await webhook(cumulative,"alias"),accepted);
    assert.equal((await webhook([paid,credit],"cumulative")).body.code,"DELIVERY_CONFLICT");
    assert.equal((await webhook([paid,credit],"alias")).body.code,"DELIVERY_CONFLICT");
    const pending=(await manage()).body.pending;
    assert.equal(pending.length,2);
    const next=pending.find((row:{id:string})=>row.id!==source.id);
    assert.deepEqual(next.events.map((event:{version:number})=>event.version),[2,3]);
    assert.equal(count("invoice_delivery_claims"),3);
    assert.equal(count("invoice_inbox_events"),1);
    const receipt={id:next.id,action:"confirmed"};
    assert.equal((await manage(receipt,"next")).body.code,"DELIVERY_NOT_IMPORTED");
    await confirm(next.events,"next");
    assert.equal((await manage(receipt,"next")).status,201);
    assert.deepEqual((await manage()).body.pending,[source]);
    assert.equal((await manage({id:source.id,action:"confirmed"},"source")).status,201);
    assert.deepEqual(await webhook(cumulative,"alias"),accepted);
    assert.equal(count("invoice_delivery_queue"),0);
    assert.equal(count("invoice_inbox_events"),3);
    assert.equal(count("journal_entries"),0);
  }finally{sql.close();}
});

test("cumulative history cannot hide changes, gaps or collisions behind another valid invoice",async()=>{
  const {sql,webhook,manage,confirm,count}=await setup();
  try{
    await confirm([issued,paid]);
    const repeated=extra(4);
    await confirm([repeated],"second");
    for(const changed of [{...issued,number:"changed"},{...issued,eventId:"unknown"},
      {...paid,lines:[{method:"cash",amountMinor:"6000"}]}]){
      assert.equal((await webhook([repeated,changed,credit,extra(9)],"delta")).body.code,"DELIVERY_CONFLICT");
    }
    assert.equal((await webhook([repeated,issued,refund,extra(9)],"delta")).body.code,"DELIVERY_SEQUENCE_PENDING");
    assert.equal(count("invoice_deliveries"),0);
    assert.equal(count("invoice_delivery_claims"),0);
    const batch=[repeated,issued,{...paid,lines:[...paid.lines].reverse()},credit,extra(9)];
    assert.equal((await webhook(batch,"delta")).status,202);
    const [row]=(await manage()).body.pending;
    assert.deepEqual(row.events.map((e:{eventId:string})=>e.eventId).sort(),["adjust","e9"]);
    assert.equal(count("invoice_inbox_events"),3);
    await confirm(row.events,"delta");
    assert.equal((await manage({id:row.id,action:"confirmed"})).status,201);
    assert.equal(count("invoice_inbox_events"),5);
    // A first receipt containing only historical events can still be acknowledged manually.
    assert.equal((await webhook([issued,paid],"historical")).status,202);
    const [prior]=(await manage()).body.pending;
    assert.equal(prior.events.length,2);
    assert.equal((await manage({id:prior.id,action:"confirmed"},"history")).status,201);
    assert.equal(count("journal_entries"),0);
  }finally{sql.close();}
});
