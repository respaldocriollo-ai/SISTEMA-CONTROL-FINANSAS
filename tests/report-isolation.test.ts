import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {tokenHash} from "../src/identity/crypto.ts";
import {fiscalWorkpaperRoute,fiscalWorkpaperSql} from "../src/fiscal-workpaper.ts";
import {invoicePortfolioRoute,invoicePortfolioSql} from "../src/integrations/invoice-portfolio.ts";
import {invoiceInboxRoute} from "../src/integrations/invoice-inbox.ts";
const {portfolioFile}=await import("../public/invoice-portfolio.js" as string);
const {fiscalFile,checkFiscal}=await import("../public/fiscal-workpaper.js" as string);
const {fiscalPeriodFile}=await import("../public/fiscal-period.js" as string);

const origin="https://app.test";
const issuerTaxId="0000000000001";
const period="2024-02";
const portfolio=(family="home",exporting=true)=>"books/one/invoice-portfolio?familyId="+family+"&asOf=2024-02-29"+(exporting?"&export=1":"");
const worksheet=(family="home",holder="same")=>"families/"+family+"/legal-entities/"+holder+"/fiscal-workpaper?month="+period;
const routes=[portfolio(),portfolio("home",false),worksheet()];
async function setup(){
  const {sql}=await fixture();
  const db=adapter(sql);
  sql.exec(`
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
      ('home','same','LocalHolder','EC','0000000000001'),
      ('away','same','ForeignHolder','EC','0000000000001'),
      ('away','private','ForeignPrivate','EC','0000000000002');
    UPDATE books SET legal_entity_id='same' WHERE id='one';
    UPDATE books SET name='ForeignProject' WHERE family_id='away' AND id='one';
    INSERT INTO users VALUES('d','operator','unused',NULL);
    INSERT INTO cashier_grants VALUES ('g','home','one','d','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('g','home','one','cash'),('g','home','one','expense');`);
  sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,'d',1,9000000000000)")
    .run(await tokenHash("d".repeat(64)));
  const cookie=(actor:string)=>"__Host-finansas_session="+actor.repeat(64);
  for(const [family,actor,number,amountMinor] of [["home","a","LOCAL001","5317"],["away","c","FOREIGN001","8273"]]){
    const source={establishment:"001",pointOfSale:"002"};
    const events=[{...source,eventId:"same",version:1,kind:"issued",invoiceId:"identical",issuerTaxId,number,
      date:"2024-02-01",dueDate:"2024-02-10",currency:"USD",baseMinor:amountMinor,taxMinor:"0",amountMinor}];
    let previewHash;
    for(const step of ["/preview",""]){
      const request=new Request(origin+"/api/v1/books/one/invoice-inbox"+step+"?familyId="+family,
        {method:"POST",headers:{origin,cookie:cookie(actor),"content-type":"application/json","idempotency-key":"same"},
          body:JSON.stringify({...source,events,previewHash})});
      const response=await invoiceInboxRoute(request,db,new Headers());
      assert.ok(response?.ok);
      previewHash=(await response.json()).previewHash;
    }
  }
  async function read(actor:string,path:string){
    const request=new Request(origin+"/api/v1/"+path,{headers:{cookie:cookie(actor)}});
    const handler=path.includes("fiscal-workpaper")?fiscalWorkpaperRoute:invoicePortfolioRoute;
    const response=await handler(request,db,new Headers());
    assert.ok(response);
    return {status:response.status,data:await response.json()};
  }
  async function denied(actor:string,path:string,status=404){
    const response=await read(actor,path);
    assert.equal(response.status,status);
    assert.deepEqual(response.data,{code:status===401?"AUTH_REQUIRED":"NOT_FOUND",requestId:null});
  }
  return {sql,db,read,denied};
}

test("same book, RUC, issuer IDs and invoice IDs in different families never merge on screen or in files",async()=>{
  const {sql,read,denied}=await setup();
  try{
    const local=(await read("a",portfolio())).data;
    assert.deepEqual(local,(await read("a",portfolio("home",false))).data);
    assert.equal(local.invoices[0].number,"LOCAL001");
    assert.equal(local.totals.dueMinor,"5317");
    const paper=(await read("a",worksheet())).data;
    assert.equal(paper.holder.name,"LocalHolder");
    assert.equal(paper.totals[0].issuedMinor,"5317");
    assert.equal((await read("c",worksheet("away"))).data.totals[0].issuedMinor,"8273");
    assert.equal((await read("c",portfolio("away"))).data.invoices[0].number,"FOREIGN001");
    for(const path of [portfolio("away"),worksheet("away"),worksheet("home","private"),worksheet("away","private")])
      await denied("a",path);
    for(const lang of ["es","en"]){
      const scope={bookId:"one",bookName:"Shop",issuerTaxId,currency:"USD",asOf:"2024-02-29",state:"all",offset:0};
      for(const file of [portfolioFile(local,scope,lang),fiscalFile(paper,paper.holder,period,lang),
        ...["xlsx","pdf"].map(format=>fiscalPeriodFile(new Map([[period,paper]]),paper.holder,period,"month",lang,checkFiscal,format))]){
        const bytes=Buffer.from(await file.arrayBuffer());
        const pdf=bytes.subarray(0,4).toString()==="%PDF";
        const encoded=(text:string)=>pdf?Buffer.from(text).toString("hex"):text;
        for(const value of ["LocalHolder","53.17"])assert.ok(bytes.includes(encoded(value)),value);
        for(const value of ["ForeignHolder","ForeignProject","FOREIGN001","82.73"])assert.ok(!bytes.includes(encoded(value)),value);
      }
    }
  }finally{sql.close();}
});

test("guest, reader, unrelated owner and cashier with real project grants receive no report data",async()=>{
  const {sql,denied}=await setup();
  try{
    for(const path of routes){
      await denied("x",path,401);
      for(const actor of ["b","c","d"])await denied(actor,path);
    }
    sql.exec("UPDATE cashier_grants SET revoked_at=5 WHERE id='g'");
    for(const path of routes)await denied("d",path);
  }finally{sql.close();}
});

test("a formerly authorized account cannot export after removal even with valid access to another family",async()=>{
  const {sql,read,denied}=await setup();
  try{
    sql.exec(`UPDATE family_memberships SET role='administrator' WHERE user_id='b';
      INSERT INTO family_memberships VALUES('away','b','administrator',NULL)`);
    for(const path of routes)assert.equal((await read("b",path)).status,200);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b' AND family_id='home'");
    for(const path of routes)await denied("b",path);
    assert.equal((await read("b",portfolio("away"))).data.invoices[0].number,"FOREIGN001");
    assert.equal((await read("b",worksheet("away"))).data.holder.name,"ForeignHolder");
  }finally{sql.close();}
});

test("revocation between authentication and the report snapshot is enforced for role changes",async()=>{
  for(const path of routes){
    const {sql,db,denied}=await setup();
    try{
      sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
      let changed=false;
      const prepare=db.prepare.bind(db);
      db.prepare=query=>{
        if(query===fiscalWorkpaperSql || query===invoicePortfolioSql){
          sql.exec("UPDATE family_memberships SET role='reader' WHERE user_id='b'");
          changed=true;
        }
        return prepare(query);
      };
      await denied("b",path);
      assert.ok(changed);
    }finally{sql.close();}
  }
});

test("single SQL snapshot rejects session removal, expiry or account disablement before the report executes",async()=>{
  for(const action of ["UPDATE sessions SET revoked_at=1 WHERE user_id='b'",
    "UPDATE sessions SET created_at=1,expires_at=2 WHERE user_id='b'",
    "UPDATE users SET disabled_at=1 WHERE id='b'"]){
    const {sql,db,denied}=await setup();
    try{
      sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
      const prepare=db.prepare.bind(db);
      let calls=0;
      db.prepare=query=>{
        calls++;
        assert.ok(query===fiscalWorkpaperSql || query===invoicePortfolioSql);
        sql.exec(action);
        return prepare(query);
      };
      for(const path of routes){
        sql.exec("UPDATE sessions SET revoked_at=NULL,expires_at=9000000000000 WHERE user_id='b'; UPDATE users SET disabled_at=NULL WHERE id='b'");
        await denied("b",path,401);
      }
      assert.equal(calls,routes.length);
    }finally{sql.close();}
  }
});
