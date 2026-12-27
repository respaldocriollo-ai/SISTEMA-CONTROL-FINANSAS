import {test} from "node:test";
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {once} from "node:events";
import {fixture,adapter} from "./planning-fixture.ts";
import worker from "../src/worker.ts";
import {randomToken,tokenHash} from "../src/identity/crypto.ts";

const source={establishment:"001",pointOfSale:"002"};
const issuer={...source,issuerTaxId:"SYNTHETIC-A",currency:"USD",invoiceId:"sample"};
const issued={...issuer,eventId:"issue",kind:"issued",version:1,date:"2024-02-29",dueDate:"2024-03-31",
  number:"001-002-0001",baseMinor:"10000",taxMinor:"1500",amountMinor:"11500",fiscalKey:"sample-key"};
const payment={...issuer,eventId:"payment",kind:"paid",version:2,paymentId:"pay",date:"2024-03-01",amountMinor:"6000",
  lines:[{method:"transfer",amountMinor:"5000"},{method:"cash",amountMinor:"1000"}]};
const body={...source,events:[issued]};
type Options={user?:string;family?:string;book?:string;origin?:string;key?:string;raw?:string;status?:number};

async function local(){
  const {sql}=await fixture();
  const DB=adapter(sql);
  sql.exec(`
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
      ('home','holder','A','EC','SYNTHETIC-A'),('home','other','B','EC','SYNTHETIC-B'),
      ('away','holder','C','EC','SYNTHETIC-A');
    UPDATE books SET legal_entity_id='holder' WHERE id='one';
    UPDATE books SET legal_entity_id='other' WHERE id='two';
    INSERT INTO users VALUES ('d','manager','unused',NULL),('e','cashier','unused',NULL);
    INSERT INTO family_memberships VALUES ('home','d','administrator',NULL);
    INSERT INTO cashier_grants VALUES ('g','home','one','e','a',1,NULL);
    DELETE FROM sessions;
  `);
  const sessions=new Map<string,string>();
  for(const actor of ["a","b","c","d","e"]){
    const token=randomToken();
    sessions.set(actor,token);
    sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,?,?)")
      .run(await tokenHash(token),actor,Date.now(),Date.now()+60000);
  }
  // The local bridge transports real HTTP requests. Worker routing, JSON parsing,
  // authentication, response headers, triggers and transactions are not mocked.
  let base="";
  const server=createServer(async(req,res)=>{
    try{
      const chunks:Buffer[]=[];
      for await(const chunk of req) chunks.push(chunk);
      const request=new Request(base+req.url,{method:req.method,headers:req.headers as Record<string,string>,
        body:chunks.length?Buffer.concat(chunks):undefined});
      const response=await worker.fetch(request,{DB});
      const headers:Record<string,string>={};
      response.headers.forEach((v,k)=>{headers[k]=v;});
      res.writeHead(response.status,headers);
      res.end(Buffer.from(await response.arrayBuffer()));
    }catch{res.writeHead(500);res.end();}
  });
  server.listen(0,"127.0.0.1");
  await once(server,"listening");
  const address=server.address();
  assert.ok(address && typeof address!=="string");
  base="http://127.0.0.1:"+address.port;
  const path=(options:Options,resource:string)=>base+"/api/v1/books/"+(options.book??"one")+"/"+resource+
    "?familyId="+(options.family??"home");
  async function send(action:"get"|"preview"|"save"|"portfolio",input?:unknown,options:Options={}){
    const {user="a",origin=base,key="sample",status=action==="save"?201:200,raw}=options;
    const resource=action==="portfolio"?"invoice-portfolio":action==="preview"?"invoice-inbox/preview":"invoice-inbox";
    const url=path(options,resource)+(action==="portfolio"?"&asOf=2024-03-31":"");
    const result=await fetch(url,{method:action==="get"||action==="portfolio"?"GET":"POST",
      headers:{origin,"content-type":"application/json","idempotency-key":key,
        cookie:"__Host-finansas_session="+(sessions.get(user)??"")},body:raw??JSON.stringify(input),
      redirect:"error",signal:AbortSignal.timeout(5000)});
    assert.equal(result.headers.get("cache-control"),"no-store");
    assert.match(result.headers.get("x-request-id")??"",/^[a-f0-9-]{36}$/);
    const data=await result.json();
    assert.equal(result.status,status,action+" status "+result.status+" "+(data.code??""));
    return data;
  }
  const count=(table:string)=>sql.prepare("SELECT COUNT(*) n FROM "+table).get()?.n;
  async function close(){
    server.close();
    server.closeAllConnections();
    await once(server,"close");
    sql.close();
  }
  return {sql,DB,send,count,close};
}

test("HTTP invoice import checks active session, book manager, issuer and civil dates before writing",async()=>{
  const {send,sql,count,close}=await local();
  try{
    for(const user of ["missing","b","c","e"]){
      const status=user==="missing"?401:404;
      await send("get",undefined,{user,status});
      await send("preview",body,{user,status});
    }
    await send("preview",body,{origin:"https://other.invalid",status:403});
    await send("preview",undefined,{raw:"{",status:400});
    await send("preview",undefined,{raw:"x".repeat(49153),status:413});
    assert.equal((await send("preview",body,{book:"two",status:422})).code,"ISSUER_SCOPE_MISMATCH");
    for(const [patch,code] of [[{date:"2023-02-29"},"INVALID_EVENT_DATE"],[{date:"9999-01-01"},"INVALID_EVENT_DATE"],
      [{dueDate:"2024-02-28"},"INVALID_DUE_DATE"],[{currency:"JPY"},"BOOK_CURRENCY_MISMATCH"],
      [{pointOfSale:"003"},"ISSUER_SCOPE_MISMATCH"],[{issuerTaxId:"SYNTHETIC-B"},"ISSUER_SCOPE_MISMATCH"],
      [{note:"unexpected"},"UNEXPECTED_FIELD"]] as const)
      assert.equal((await send("preview",{...source,events:[{...issued,...patch}]},{status:422})).code,code);
    const manager=await send("preview",body,{user:"d"});
    const confirmation={...body,previewHash:manager.previewHash};
    await send("save",confirmation,{status:409});
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='d'");
    await send("save",confirmation,{user:"d",status:404});
    assert.equal(count("invoice_inbox_batches"),0);
    assert.equal(count("invoice_inbox_events"),0);
  }finally{await close();}
});

test("HTTP retries keep a single document and cross-family separation, with no accounting side effects",async()=>{
  const {send,count,close}=await local();
  try{
    const batch={...source,events:[payment,issued,issued]};
    const preview=await send("preview",batch);
    assert.equal(preview.accepted,2);
    assert.equal(preview.duplicates,1);
    const confirmation={...batch,previewHash:preview.previewHash};
    assert.deepEqual(await send("save",confirmation),preview);
    assert.deepEqual(await send("save",{...confirmation,events:[issued,issued,payment]}),preview);
    assert.equal(count("invoice_inbox_batches"),1);
    assert.equal((await send("save",{...body,previewHash:preview.previewHash},{status:409})).code,"IDEMPOTENCY_CONFLICT");
    const repeated=await send("preview",batch,{user:"d"});
    assert.equal(repeated.accepted,0);
    assert.equal(repeated.duplicates,3);
    await send("save",{...batch,previewHash:repeated.previewHash},{user:"d"});
    assert.equal(count("invoice_inbox_events"),2);
    const portfolio=await send("portfolio");
    assert.equal(portfolio.totals.invoiceCount,1);
    assert.equal(portfolio.totals.dueMinor,"5500");
    const other={user:"c",family:"away"};
    assert.equal((await send("get",undefined,other)).invoices.length,0);
    const independent=await send("preview",body,other);
    await send("save",{...body,previewHash:independent.previewHash},other);
    assert.equal((await send("portfolio",undefined,other)).totals.dueMinor,"11500");
    assert.equal((await send("portfolio")).totals.dueMinor,"5500");
    for(const table of ["journal_entries","obligations","finance_events"]) assert.equal(count(table),0);
  }finally{await close();}
});

function barrier(){
  let resolve!:()=>void;
  const promise=new Promise<void>(done=>{resolve=done;});
  return {promise,resolve};
}

for(const position of ["after receipt lookup","before reference check"]) test("HTTP retry returns the original receipt when a concurrent confirmation commits "+position,async()=>{
  const {send,count,close,DB}=await local();
  const pause=barrier(),resume=barrier();
  try{
    const preview=await send("preview",body);
    const confirmation={...body,previewHash:preview.previewHash};
    const prepare=DB.prepare.bind(DB);
    let first=true;
    DB.prepare=query=>{
      const statement=prepare(query);
      const before=position==="before reference check";
      if(first && query.includes(before?"WITH pending AS":"SELECT fingerprint,receipt FROM invoice_inbox_batches")){
        first=false;
        const read=statement.first.bind(statement);
        statement.first=async<T>()=>{
          const result=before?null:await read<T>();
          pause.resolve();
          await resume.promise;
          return before?read<T>():result;
        };
      }
      return statement;
    };
    const pending=send("save",confirmation);
    await Promise.race([pause.promise,pending.then(()=>{throw Error("Receipt barrier missing");})]);
    const committed=await send("save",confirmation);
    resume.resolve();
    assert.deepEqual(await pending,committed);
    assert.equal(count("invoice_inbox_batches"),1);
    assert.equal(count("invoice_inbox_events"),1);
  }finally{resume.resolve();await close();}
});

test("HTTP idempotency keys belong to one actor in one book and family, even with matching invoice IDs",async()=>{
  const {send,count,close}=await local();
  try{
    const owner=await send("preview",body);
    const ownBody={...body,previewHash:owner.previewHash};
    await send("save",ownBody);
    const manager={user:"d"};
    const other=await send("preview",body,manager);
    assert.notEqual(owner.previewHash,other.previewHash);
    assert.equal((await send("save",ownBody,{...manager,status:409})).code,"INBOX_PREVIEW_CHANGED");
    const theirBody={...body,previewHash:other.previewHash};
    assert.equal((await send("save",theirBody,manager)).accepted,0);
    assert.deepEqual(await send("save",theirBody,manager),other);
    assert.deepEqual(await send("save",ownBody),owner);
    const foreign={user:"c",family:"away"};
    assert.equal((await send("save",ownBody,{...foreign,status:409})).code,"INBOX_PREVIEW_CHANGED");
    const ownForeign=await send("preview",body,foreign);
    assert.notEqual(ownForeign.previewHash,owner.previewHash);
    assert.equal((await send("save",{...body,previewHash:ownForeign.previewHash},foreign)).accepted,1);
    assert.equal(count("invoice_inbox_batches"),3);
    assert.equal(count("invoice_inbox_events"),2);
  }finally{await close();}
});

for(const [caseName,change] of [
  ["role revoked","UPDATE family_memberships SET revoked_at=1 WHERE family_id='home' AND user_id='d'"],
  ["downgraded","UPDATE family_memberships SET role='reader' WHERE family_id='home' AND user_id='d'"],
  ["session ended","UPDATE sessions SET revoked_at=1 WHERE user_id='d'"],
  ["user suspended","UPDATE users SET disabled_at=1 WHERE id='d'"],
]) test("HTTP receipt is withheld after access check if "+caseName,async()=>{
  const {send,sql,DB,count,close}=await local();
  try{
    const actor={user:"d"};
    const preview=await send("preview",body,actor);
    const confirmation={...body,previewHash:preview.previewHash};
    await send("save",confirmation,actor);
    const prepare=DB.prepare.bind(DB);
    let checks=0;
    DB.prepare=query=>{
      if(query.includes("SELECT fingerprint,receipt FROM invoice_inbox_batches") && checks++===0) sql.exec(change);
      return prepare(query);
    };
    const rejected=await send("save",confirmation,{...actor,status:409});
    assert.equal(rejected.invoices,undefined);
    assert.equal(rejected.previewHash,undefined);
    assert.equal(checks,2);
    assert.equal(count("invoice_inbox_batches"),1);
    assert.equal(count("invoice_inbox_events"),1);
  }finally{await close();}
});
