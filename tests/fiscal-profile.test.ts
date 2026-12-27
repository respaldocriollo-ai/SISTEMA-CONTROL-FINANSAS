import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {fiscalProfileRoute} from "../src/fiscal-profile.ts";

const origin="https://app.test";
const effectiveDate="2024-02-29";
const details={regime:"Régimen declarado",activity:"Servicios",obligations:["ats","vat"],
  sourceUrl:"https://www.sri.gob.ec/impuesto-al-valor-agregado-iva"};
async function setup() {
  const {sql}=await fixture();
  const db=adapter(sql);
  sql.exec(`
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
      ('home','ec','Example','EC','0123456789001'),('home','other','Other','EC','0123456789002'),
      ('away','ec','External','EC','0123456789001'),('home','pe','Peru','PE','0123456789003'),
      ('home','missing','Missing','EC',NULL),('home','invalid','Invalid','EC','012345678900A');
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
    UPDATE books SET legal_entity_id='ec' WHERE id='one';
  `);
  async function call(input?:unknown,key="first",user="a",holder="ec",family="home",site=origin,method=input?"POST":"GET"){
    const request=new Request(origin+"/api/v1/families/"+family+"/legal-entities/"+holder+"/fiscal-profile",{
      method,headers:{origin:site,cookie:"__Host-finansas_session="+user.repeat(64),
        "content-type":"application/json","idempotency-key":key},body:JSON.stringify(input)});
    const res=await fiscalProfileRoute(request,db,new Headers());
    assert.ok(res);
    return {status:res.status,body:await res.json()};
  }
  const current=(await call()).body;
  const base={holderVersion:current.holderVersion,revision:0,effectiveDate,reason:"Verificación inicial",reviewed:true};
  const activation={...base,...details,enabled:true};
  const deactivate={...base,revision:1,enabled:false,reason:"Inactivar tras revisión"};
  return {sql,call,current,activation,deactivate};
}

test("Ecuador requires explicit review, keeps an immutable dated history and never posts balances",async()=>{
  const {sql,call,current,activation,deactivate}=await setup();
  try {
    assert.equal(current.revision,0);
    assert.equal(current.enabled,false);
    assert.equal(current.profile,null);
    assert.equal(current.effectiveDate,null);
    assert.equal((await call({...deactivate,revision:0})).status,409);
    const saved=await call(activation);
    assert.deepEqual(saved,{status:201,body:{holderId:"ec",revision:1,enabled:true,effectiveDate}});
    assert.deepEqual(await call({...activation,obligations:["vat","ats"]}),saved);
    assert.equal((await call({...activation,reason:"Alterado"})).body.code,"IDEMPOTENCY_CONFLICT");
    const active=(await call()).body;
    assert.equal(active.enabled,true);
    assert.equal(active.revision,1);
    assert.equal(typeof active.profile.reviewedAt,"number");
    assert.deepEqual(active.profile,{...details,effectiveDate,obligations:["vat","ats"],reviewedAt:active.profile.reviewedAt});
    assert.equal((await call({...deactivate,effectiveDate:"2024-02-28"},"early")).status,409);
    const off=await call(deactivate,"off");
    assert.equal(off.status,201);
    assert.deepEqual(await call(deactivate,"off"),off);
    assert.deepEqual(await call(activation),saved);
    const disabled=(await call()).body;
    assert.equal(disabled.enabled,false);
    assert.equal(disabled.profile,null);
    assert.equal(disabled.effectiveDate,effectiveDate);
    assert.equal(disabled.revision,2);
    assert.equal((await call({...deactivate,revision:2},"again")).status,409);
    assert.equal((await call({...activation,revision:2,obligations:[]},"new")).status,201);
    assert.deepEqual((await call()).body.profile.obligations,[]);
    const events=sql.prepare("SELECT revision,enabled,actor_id,reviewed FROM fiscal_profile_events ORDER BY revision")
      .all().map(row=>Object.values(row));
    assert.deepEqual(events,[[1,1,"a",1],[2,0,"a",1],[3,1,"a",1]]);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,0);
    assert.throws(()=>sql.exec("DELETE FROM fiscal_profile_events"),/IMMUTABLE_FISCAL_PROFILE/);
    assert.throws(()=>sql.exec("UPDATE fiscal_profile_events SET enabled=0"),/IMMUTABLE_FISCAL_PROFILE/);
    assert.throws(()=>sql.exec("INSERT OR REPLACE INTO fiscal_profile_events SELECT * FROM fiscal_profile_events"),/FISCAL_PROFILE_CONFLICT/);
  } finally {sql.close();}
});

test("holder and actor isolation survives role changes, archive/restore and RUC edits",async()=>{
  const {sql,call,activation}=await setup();
  try {
    for(const user of ["x","c","b"]) {
      assert.equal((await call(undefined,"k",user)).status,user==="x"?401:404);
      assert.equal((await call(activation,"k",user)).status,user==="x"?401:404);
    }
    assert.equal((await call(activation,"k","a","ec","away")).status,404);
    assert.equal((await call(activation,"k","c","ec","away")).status,409);
    assert.equal((await call(activation,"k","a","other")).status,409);
    for(const holder of ["missing","invalid","pe"]) {
      assert.equal((await call(undefined,"k","a",holder)).body.code,holder==="pe"?"ECUADOR_ONLY":"RUC_REQUIRED");
      assert.equal((await call(activation,"k","a",holder)).status,422);
    }
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.equal((await call(activation,"k","b")).status,201);
    assert.equal((await call(activation,"k","a")).body.code,"FISCAL_PROFILE_CONFLICT");
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await call(activation,"k","b")).status,404);
    assert.equal((await call(undefined,"k","c","ec","away")).body.revision,0);
    assert.equal((await call(undefined,"k","a","other")).body.revision,0);
    sql.exec("UPDATE legal_entities SET archived_at=1 WHERE family_id='home' AND id='ec'");
    assert.equal((await call()).status,404);
    sql.exec("UPDATE legal_entities SET archived_at=NULL WHERE family_id='home' AND id='ec'");
    const restored=(await call()).body;
    assert.equal(restored.profile,null);
    assert.equal(restored.enabled,false);
    assert.equal(restored.revision,1);
    assert.notEqual(restored.holderVersion,activation.holderVersion);
    assert.equal((await call({...activation,revision:1})).status,409);
    const next={...activation,revision:1,holderVersion:restored.holderVersion};
    assert.equal((await call(next,"next")).status,201);
    sql.exec("UPDATE legal_entities SET tax_identifier='0123456789022' WHERE family_id='home' AND id='ec'");
    assert.equal((await call()).body.enabled,false);
    assert.equal((await call(next,"next")).status,409);
  } finally {sql.close();}
});

test("conflicting submissions serialize and identical retries recover the same receipt",async()=>{
  const {sql,call,activation,deactivate}=await setup();
  try {
    const two=await Promise.all([call(activation,"k1"),call({...activation,regime:"Alternativo"},"k2")]);
    assert.deepEqual(two.map(r=>r.status).sort(),[201,409]);
    const both=await Promise.all([call(deactivate,"off"),call(deactivate,"off")]);
    assert.equal(both[0].status,201);
    assert.deepEqual(both[0],both[1]);
    assert.equal(sql.prepare("SELECT count(*) n FROM fiscal_profile_events").get()!.n,2);
  } finally {sql.close();}
});

test("only explicit reviews with calendar dates and official HTTPS references are accepted",async()=>{
  const {sql,call,activation,deactivate}=await setup();
  try {
    assert.equal((await call(activation,"","a")).body.code,"IDEMPOTENCY_KEY_REQUIRED");
    assert.equal((await call(activation,"k","a","ec","home","https://elsewhere.test")).status,403);
    assert.equal((await call(undefined,"k","a","ec","home",origin,"DELETE")).status,405);
    for(const patch of [{enabled:"true"},{reviewed:false},{reviewed:1},{reason:" "},{revision:-1},{revision:"0"},
      {regime:"a"},{activity:"x".repeat(161)},{activity:"a\0b"},{obligations:["vat","vat"]},{obligations:["VAT"]},
      {obligations:null},{extra:true},{effectiveDate:"2025-02-29"},{effectiveDate:"2999-01-01"},{effectiveDate:"1899-12-31"},
      ...["https://www.sri.gob.ec.attacker.invalid/","http://www.sri.gob.ec/","https://www.sri.gob.ec@elsewhere.test/",
        "https://www.sri.gob.ec:443/","https://www.sri.gob.ec/?r=foo","https://www.sri.gob.ec/#unsafe",
        "https://www.sri.gob.ec/../unsafe","https://www.sri.gob.ec/%2f","https://www.sri.gob.ec//example.org",
        "https://www.sri.gob.ec\\example.org"].map(sourceUrl=>({sourceUrl}))]) {
      assert.equal((await call({...activation,...patch})).body.code,"INVALID_INPUT");
    }
    assert.equal((await call({...activation,sourceUrl:"https://www.sri.gob.ec/"})).status,201);
    assert.equal((await call({...deactivate,regime:"Stale"},"off")).status,400);
  } finally {sql.close();}
});
