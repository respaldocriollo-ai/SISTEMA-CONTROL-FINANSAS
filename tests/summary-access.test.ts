import worker from "../src/worker.ts";
import {reportSql} from "../src/category-report.ts";
import {tokenHash} from "../src/identity/crypto.ts";
import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";

test("summary requires a current membership in the actual family and a valid session",async()=>{
  const {sql,call}=await fixture();
  const path="summary?from=2024-01-01&to=2024-01-31";
  const read=(user:string)=>call(path,"GET",undefined,user);
  try {
    assert.equal((await call("entries","POST",{currency:"USD",kind:"expense",amountMinor:"1000",
      effectiveDate:"2024-01-31",lateReason:"Historical posting",cashAccountId:"cash",categoryAccountId:"expense"})).status,201);
    assert.equal((await read("b")).body.netMinor,"-1000");
    assert.equal((await read("c")).status,404);
    assert.equal((await read("d")).status,401);
    assert.equal((await call(path,"GET",undefined,"a","k","missing")).status,404);
    assert.equal((await call("summary?from=2024-01-01&to=2025-02-01")).status,400);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await read("b")).status,404);
    sql.exec("UPDATE sessions SET revoked_at=created_at+1 WHERE user_id='a'");
    assert.equal((await read("a")).status,401);
  } finally {sql.close();}
});

test("worker dispatches account writes to the catalog and reads to the journal",async()=>{
  const {sql}=await fixture();
  const DB=adapter(sql);
  const origin="https://app.test";
  const send=(resource:string,body?:object)=>worker.fetch(new Request(
    origin+"/api/v1/books/one/"+resource+"?familyId=home&from=2024-01-01&to=2024-01-31",{
      method:body?"POST":"GET",body:JSON.stringify(body),
      headers:{origin,"content-type":"application/json",cookie:"__Host-finansas_session="+"a".repeat(64)}
    }),{DB});
  try {
    assert.equal((await send("accounts",{kind:"income",name:"Ventas"})).status,201);
    assert.equal((await send("accounts")).status,200);
    assert.equal((await send("summary")).status,200);
  } finally {sql.close();}
});

test("report resolves actor, book, exact dates and signed totals in one scoped Worker read",async()=>{
  const {sql,call}=await fixture();
  const DB=adapter(sql);
  const prepare=DB.prepare.bind(DB);
  let queries:string[]=[];
  DB.prepare=query=>{queries.push(query);return prepare(query);};
  const read=async(user:string,family="home",book="one",from="2024-01-01",to="2024-01-31")=>{
    const path="https://app.test/api/v1/books/"+book+"/report?"+new URLSearchParams({familyId:family,from,to});
    queries=[];
    const response=await worker.fetch(new Request(path,{headers:{cookie:"__Host-finansas_session="+user.repeat(64)}}),{DB});
    assert.equal(response.headers.get("cache-control"),"no-store");
    assert.equal(queries.length,1);
    assert.equal(queries[0],reportSql);
    return {status:response.status,data:await response.json()};
  };
  try{
    sql.exec(`INSERT INTO users VALUES('d','Cashier','unused',NULL);
      INSERT INTO cashier_grants VALUES('grant','home','one','d','a',1,NULL);
      INSERT INTO cashier_accounts VALUES('grant','home','one','cash'),('grant','home','one','expense');`);
    sql.prepare("INSERT INTO sessions (token_hash,user_id,created_at,expires_at) VALUES (?,'d',1,9000000000000)")
      .run(await tokenHash("d".repeat(64)));
    for(const [i,effectiveDate] of ["2023-12-31","2024-01-01","2024-01-31","2024-02-01"].entries()){
      const entry=await call("entries","POST",{currency:"USD",kind:"expense",amountMinor:String(100+i),
        effectiveDate,lateReason:"Historical posting",cashAccountId:"cash",categoryAccountId:"expense",note:"local-"+i},"a","expense-"+i);
      assert.equal(entry.status,201);
    }
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+reportSql).all().map(row=>row.detail).join("\n");
    for(const index of ["journal_by_date","finance_by_date"]){
      assert.match(plan,new RegExp(index+" .*family_id=.*book_id=.*effective_date>.*effective_date<"));
    }
    const owner=await read("a");
    assert.equal(owner.status,200);
    assert.equal(owner.data.netMinor,"-203");
    assert.equal(owner.data.currency,"USD");
    assert.deepEqual(owner.data.transactions.map((row:{note:string})=>row.note),["local-1","local-2"]);
    assert.equal(owner.data.categories[0].entryCount,"2");
    assert.ok(!("authenticated" in owner.data));
    assert.deepEqual(await read("b"),owner);
    assert.deepEqual((await read("c","away")).data.transactions,[]);
    for(const response of [await read("a","away"),await read("c"),await read("d"),await read("a","home","missing")]){
      assert.equal(response.status,404);
      assert.equal(response.data.code,"NOT_FOUND");
      assert.ok(!("transactions" in response.data));
    }
    assert.equal((await read("e")).status,401);
    assert.equal((await read("a","bad!")).data.code,"INVALID_INPUT");
    for(const [from,to] of [["2024-02-30","2024-03-01"],["2024-01-01","2025-01-02"],["2024-01-02","2024-01-01"]]){
      assert.equal((await read("a","home","one",from,to)).data.code,"INVALID_DATE_RANGE");
    }
    assert.equal((await read("a","home","one","2024-01-01","2025-01-01")).status,200);
    assert.equal((await read("e","","missing","","")).status,401);
    assert.equal((await read("d","home","one","","")).status,404);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.deepEqual(await read("b"),owner);
    sql.exec("UPDATE books SET archived_at=42 WHERE family_id='home' AND id='one'");
    assert.deepEqual(await read("b"),owner);
    sql.exec("UPDATE family_memberships SET revoked_at=42 WHERE user_id='b'");
    assert.equal((await read("b")).status,404);
    sql.exec("UPDATE users SET disabled_at=42 WHERE id='a'");
    assert.equal((await read("a")).status,401);
    sql.exec("UPDATE sessions SET revoked_at=42 WHERE user_id='c'");
    assert.equal((await read("c","away")).status,401);
  }finally{sql.close();}
});
