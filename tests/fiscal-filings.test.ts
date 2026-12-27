import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {fiscalProfileRoute} from "../src/fiscal-profile.ts";
import {fiscalFilingsRoute} from "../src/fiscal-filings.ts";

const origin="https://app.test";
const subject="vat",period="2024-02",date="2024-03-05";
const history="year=2024&obligation=vat&period=2024-02";

async function setup() {
  const {sql}=await fixture();
  const db=adapter(sql);
  sql.exec(`
    INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
      ('home','ec','Example','EC','0123456789001'),('home','other','Other','EC','0123456789002'),
      ('away','ec','External','EC','0123456789001'),('home','pe','Other country','PE','0123456789001'),
      ('home','invalid','Wrong code','EC','0123456789');
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
  `);
  async function call(input?:unknown,key="key",query="year=2024",user="a",holder="ec",family="home",site=origin,profile=false) {
    const path="/api/v1/families/"+family+"/legal-entities/"+holder+(profile?"/fiscal-profile":"/fiscal-filings");
    const request=new Request(origin+path+(query?"?"+query:""),{method:input?"POST":"GET",
      headers:{origin:site,cookie:"__Host-finansas_session="+user.repeat(64),
        "content-type":"application/json","idempotency-key":key},body:JSON.stringify(input)});
    const res=await (profile?fiscalProfileRoute:fiscalFilingsRoute)(request,db,new Headers());
    assert.ok(res);
    return {status:res.status,body:await res.json()};
  }
  async function profile(obligations:string[]|null=["vat","income","ats"],holder="ec",family="home",user="a") {
    const current=(await call(undefined,"k","",user,holder,family,origin,true)).body;
    const {holderVersion,revision}=current;
    const input={holderVersion,revision,enabled:!!obligations,effectiveDate:"2024-01-01",reviewed:true,reason:"Profile review",
      ...(obligations?{regime:"Declared",activity:"Service",obligations,sourceUrl:"https://www.sri.gob.ec/"}:{})};
    const result=await call(input,"profile"+revision,"",user,holder,family,origin,true);
    assert.equal(result.status,201);
    return {holderVersion,profileRevision:revision+1};
  }
  const active=await profile();
  const base={...active,revision:0,obligation:subject,period,date,reviewed:true};
  const submitted={...base,state:"submitted",amountMinor:"1450",reference:"INT-1"};
  const paid={...submitted,revision:1,state:"paid",reference:"PAY-1"};
  return {sql,db,call,profile,base,submitted,paid};
}

test("reviewed filing and payment history is immutable, year-scoped and separate from money",async()=>{
  const {sql,call,base,submitted,paid}=await setup();
  try {
    const saved=await call({...base,state:"pending"},"new");
    assert.deepEqual(saved,{status:201,body:{obligation:subject,period,state:"pending",revision:1}});
    assert.equal((await call({...base,state:"prepared",revision:1},"draft")).status,201);
    assert.equal((await call({...submitted,revision:2},"submit")).status,201);
    assert.equal((await call({...paid,revision:3},"pay")).status,201);
    assert.equal((await call({...submitted,revision:4,state:"correction",reference:"COR-2",amountMinor:"0"},"newer")).status,201);
    assert.equal((await call({...submitted,period:"2024-S1"},"semester")).status,201);
    assert.equal((await call({...submitted,period:"2024",obligation:"income"},"annual")).status,201);
    assert.equal((await call({...submitted,period:"2023",obligation:"income"},"prior")).status,201);
    const page=(await call()).body;
    assert.equal(page.currency,"USD");
    assert.equal(page.year,"2024");
    assert.equal(page.filings.length,3);
    const row=page.filings.find((e:{period:string})=>e.period===period);
    assert.equal(row.state,"correction");
    assert.equal(row.amountMinor,"0");
    assert.equal(row.revision,5);
    assert.equal(typeof row.recordedAt,"number");
    const rows=(await call(undefined,"k",history)).body.filings;
    assert.deepEqual(rows.map((e:{state:string})=>e.state),["correction","paid","submitted","prepared","pending"]);
    assert.equal(rows[1].amountMinor,"1450");
    assert.equal(rows[4].amountMinor,null);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,0);
    assert.throws(()=>sql.exec("DELETE FROM fiscal_filing_events"),/IMMUTABLE_FISCAL_FILING/);
    assert.throws(()=>sql.exec("UPDATE fiscal_filing_events SET revision=20"),/IMMUTABLE_FISCAL_FILING/);
    assert.throws(()=>sql.exec("INSERT OR REPLACE INTO fiscal_filing_events SELECT * FROM fiscal_filing_events"),/FISCAL_FILING_CONFLICT/);
  } finally {sql.close();}
});

test("conflicting transitions, dates, amount changes, retries and concurrent decisions",async()=>{
  const {sql,call,submitted,paid}=await setup();
  try {
    assert.equal((await call({...paid,revision:0})).status,409);
    const pair=await Promise.all([call(submitted),call(submitted)]);
    assert.equal(pair[0].status,201);
    assert.deepEqual(pair[0],pair[1]);
    assert.equal((await call({...submitted,reference:"INT-2"})).body.code,"IDEMPOTENCY_CONFLICT");
    for (const patch of [{date:"2024-03-04"},{state:"pending"},{amountMinor:"1451"},{reference:"INT-1"},{revision:2}]) {
      assert.equal((await call({...paid,...patch},"invalid")).body.code,"FISCAL_FILING_CONFLICT");
    }
    const race=await Promise.all([call(paid,"a"),call({...paid,reference:"PAY-2"},"b")]);
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
    assert.equal(sql.prepare("SELECT count(*) n FROM fiscal_filing_events").get()!.n,2);
  } finally {sql.close();}
});

test("only current Ecuador profile and selected obligations survive authorization and identity changes",async()=>{
  const {sql,call,submitted,profile}=await setup();
  try {
    for(const user of ["b","c","x"]) {
      assert.equal((await call(submitted,"key","",user)).status,user==="x"?401:404);
      assert.equal((await call(undefined,"key","year=2024",user)).status,user==="x"?401:404);
    }
    assert.equal((await call(submitted,"k","","a","pe")).body.code,"ECUADOR_ONLY");
    assert.equal((await call(submitted,"k","","a","invalid")).body.code,"RUC_REQUIRED");
    assert.equal((await call(submitted,"k","","a","other")).body.code,"FISCAL_PROFILE_REQUIRED");
    await profile(["vat"],"other");
    await profile(["vat"],"ec","away","c");
    assert.equal((await call(submitted,"k","","a","other")).status,409);
    assert.equal((await call(submitted,"k","","c","ec","away")).status,409);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.equal((await call(submitted,"key","","b")).status,201);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await call(submitted,"key","","b")).status,404);
    assert.equal((await call(submitted)).status,409);
    assert.equal((await call(undefined,"k","year=2024","c","ec","away")).body.filings.length,0);
    await profile(["income"]);
    assert.equal((await call()).body.filings.length,0);
    assert.equal((await call(undefined,"k",history)).body.code,"FISCAL_OBLIGATION_REQUIRED");
    await profile(null);
    assert.equal((await call()).body.code,"FISCAL_PROFILE_REQUIRED");
    assert.equal((await call(submitted)).status,422);
    await profile();
    assert.equal((await call()).body.filings.length,1);
    assert.equal((await call(submitted)).status,409);
    sql.exec("UPDATE legal_entities SET name='Updated' WHERE family_id='home' AND id='ec'");
    assert.equal((await call()).status,422);
    await profile();
    assert.equal((await call()).body.filings.length,1);
    sql.exec("UPDATE legal_entities SET tax_identifier='0123456789003' WHERE family_id='home' AND id='ec'");
    const next=await profile();
    assert.equal((await call()).body.filings.length,0);
    assert.equal((await call({...submitted,...next},"fresh")).status,201);
    assert.equal(sql.prepare("SELECT count(*) n FROM fiscal_filing_events").get()!.n,2);
  } finally {sql.close();}
});

test("only internal references, civil dates and USD minor strings accepted, no payments on ATS",async()=>{
  const {sql,call,submitted}=await setup();
  try {
    assert.equal((await call(submitted,"")).status,400);
    assert.equal((await call(submitted,"k","","a","ec","home","https://other.test")).status,403);
    assert.equal((await call({...submitted,obligation:"withholding"})).body.code,"FISCAL_OBLIGATION_REQUIRED");
    for(const query of ["","year=1888","year=2024&before=1",history+"&before=-1","year=2024&year=2024",
      "year=2024&period=2024","year=2024&obligation=vat&period=2023"]) {
      assert.equal((await call(undefined,"k",query)).status,400);
    }
    for(const patch of [{reviewed:false},{revision:-1},{currency:"USD"},{attachment:"x"},{period:"2024-S2"},
      {period:"2024-13"},{date:"2025-02-29"},{date:"2999-01-01"},{reference:null},{reference:"qa@example.test"},
      {reference:"DOC-1234567890"},{reference:"https://bad.test/"},{amountMinor:"001"},{amountMinor:12},
      {amountMinor:"1000000000001"},{amountMinor:null},{obligation:"ats"}]) {
      assert.equal((await call({...submitted,...patch})).status,400);
    }
    const ats={...submitted,obligation:"ats",amountMinor:null};
    assert.equal((await call(ats)).status,201);
    assert.equal((await call({...ats,revision:1,state:"paid"},"x")).status,400);
  } finally {sql.close();}
});

test("history cursor returns only previous revisions of one period",async()=>{
  const {sql,call,base}=await setup();
  try {
    for(let revision=0;revision<22;revision++) {
      assert.equal((await call({...base,revision,state:revision%2?"prepared":"pending"},"step"+revision)).status,201);
    }
    const first=(await call(undefined,"k",history)).body;
    assert.equal(first.filings.length,20);
    assert.equal(first.nextBefore,3);
    const last=(await call(undefined,"k",history+"&before="+first.nextBefore)).body;
    assert.equal(last.nextBefore,null);
    assert.deepEqual(last.filings.map((e:{revision:number})=>e.revision),[2,1]);
  } finally {sql.close();}
});

test("GET keeps authentication, authorization and validation precedence with one D1 call or none without a cookie",async()=>{
  const {sql,db,call,submitted}=await setup();
  try{
    assert.equal((await call(submitted)).status,201);
    const original=db.prepare;
    let statements=0,reads=0;
    db.prepare=query=>{
      statements++;
      const binding=original(query),first=binding.first;
      binding.first=async<T>()=>{reads++;return first<T>();};
      return binding;
    };
    const verify=async(user:string,query:string,holder:string,status:number,code?:string)=>{
      statements=reads=0;
      const output=await call(undefined,"k",query,user,holder);
      assert.equal(output.status,status);
      assert.equal(statements,user?1:0);
      assert.equal(reads,statements);
      if(code) assert.deepEqual(output.body,{code,requestId:null});
      return output.body;
    };
    for(const query of [history,"year=2024","year=bad","year=2024&year=2022"]){
      await verify("",query,"ec",401,"AUTH_REQUIRED");
      await verify("d",query,"ec",401,"AUTH_REQUIRED");
      await verify("b",query,"ec",404,"NOT_FOUND");
      await verify("c",query,"ec",404,"NOT_FOUND");
      await verify("a",query,"unknown",404,"NOT_FOUND");
      await verify("a",query,"pe",422,"ECUADOR_ONLY");
      await verify("a",query,"invalid",422,"RUC_REQUIRED");
      await verify("a",query,"other",422,"FISCAL_PROFILE_REQUIRED");
    }
    await verify("a","year=2024&year=2024","ec",400,"INVALID_INPUT");
    await verify("a","year=2024&obligation=withholding&period=2024","ec",422,"FISCAL_OBLIGATION_REQUIRED");
    const annual=await verify("a","year=2024","ec",200);
    assert.equal(annual.filings.length,1);
    assert.deepEqual(await verify("a",history,"ec",200),annual);
    assert.deepEqual((await verify("a","year=2023","ec",200)).filings,[]);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.deepEqual(await verify("b",history,"ec",200),annual);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    await verify("b",history,"ec",404,"NOT_FOUND");
    sql.exec("UPDATE users SET disabled_at=1 WHERE id='a'");
    await verify("a",history,"ec",401,"AUTH_REQUIRED");
    sql.exec("UPDATE users SET disabled_at=NULL WHERE id='a'; UPDATE sessions SET revoked_at=1 WHERE user_id='a'");
    await verify("a","year=2024","ec",401,"AUTH_REQUIRED");
    sql.exec("UPDATE sessions SET revoked_at=NULL,created_at=1,expires_at=2 WHERE user_id='a'");
    await verify("a","year=2024","ec",401,"AUTH_REQUIRED");
  }finally{sql.close();}
});

test("annual GET returns latest records for 60 separate periods and obligations in one stable projection",async()=>{
  const {sql,profile,call,base}=await setup();
  try{
    const choices=["ats","income","vat","withholding"];
    const version=await profile(choices);
    const periods=["2024","2024-S1","2024-S2",...Array.from({length:12},(_,i)=>"2024-"+String(i+1).padStart(2,"0"))];
    for(const period of periods) for(const obligation of choices){
      const input={...base,...version,obligation,period,date:"2025-01-01",state:"pending"};
      const key=obligation+"-"+period;
      assert.equal((await call(input,key)).status,201);
      if(obligation==="vat"){
        assert.equal((await call({...input,revision:1,state:"prepared",amountMinor:"1000000000000"},key+"-next")).status,201);
      }
    }
    const {body}=await call();
    assert.equal(body.nextBefore,null);
    assert.deepEqual(body.filings.map((row:{period:string;obligation:string})=>[row.period,row.obligation]),
      periods.sort().reverse().flatMap(p=>choices.map(k=>[p,k])));
    for(const row of body.filings){
      assert.equal(row.revision,row.obligation==="vat"?2:1);
      assert.equal(row.amountMinor,row.obligation==="vat"?"1000000000000":null);
      assert.deepEqual(Object.keys(row).sort(),["amountMinor","date","obligation","period","recordedAt","reference","revision","state"]);
    }
  }finally{sql.close();}
});
