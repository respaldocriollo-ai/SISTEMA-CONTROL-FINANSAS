import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./planning-fixture.ts";
import {settlement} from "../src/professional-fees.ts";

test("monthly fees separate cash accounts, actual costs and payments without changing journal",async()=>{
  const {sql,call}=await fixture();
  try{
    for(const [id,kind] of [["lab","income"],["visit","income"],["post","expense"],["paid","expense"],["other","cash"]]){
      sql.prepare("INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one',?,?,?)").run(id,id,kind);
    }
    const today=new Date().toISOString().slice(0,10),month=today.slice(0,7);
    const path="fees?cashId=cash&month="+month;
    const terms={payment:"paid",currency:"USD",revision:0,rules:[
      {income:"lab",bps:5000,costs:["post","expense"]},{income:"visit",bps:2500,costs:[]}]};
    assert.equal((await call(path,"POST",terms,"b")).status,404);
    assert.equal((await call(path,"GET",undefined,"b")).status,404);
    assert.equal((await call(path,"POST",{...terms,payment:"post"})).status,400);
    assert.equal((await call(path,"POST",{...terms,payment:"visit"})).status,400);
    assert.equal((await call(path,"POST",{...terms,payment:"missing"})).status,409);
    assert.equal((await call(path,"POST",terms)).status,201);
    assert.equal((await call(path,"POST",terms)).status,409);
    for(const [category,amount,kind,cash="cash"] of [["visit","8000","income"],["lab","10001","income"],
        ["expense","2000","expense"],["post","1000","expense"],["paid","2500","expense"],["lab","50000","income","other"]]){
      const response=await call("entries","POST",{kind,amountMinor:amount,currency:"USD",cashAccountId:cash,
        categoryAccountId:category,effectiveDate:today},"a",category+cash);
      assert.equal(response.status,201,JSON.stringify(response.body));
    }
    const report=(await call(path)).body;
    assert.equal(report.earned,"5501");
    assert.equal(report.paid,"2500");
    assert.equal(report.difference,"3001");
    assert.equal(report.lines[0].base,"7001");
    assert.equal((await call(path.replace("=cash","=other"))).body.earned,"0");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n,6);
    const id=sql.prepare("SELECT id FROM journal_entries WHERE category_account_id='paid'").get()?.id;
    assert.equal((await call("entries/"+id+"/reverse","POST",{reason:"Mistake",effectiveDate:today},"a","rev")).status,201);
    assert.equal((await call(path)).body.difference,"5501");
    const future=path.replace(month,"2099-12");
    assert.equal((await call(future)).body.since,month);
    assert.equal((await call(future,"POST",{...terms,revision:1,rules:[]})).status,201);
    assert.equal((await call(path)).body.earned,"5501");
  }finally{sql.close();}
});
test("negative margin never generates negative compensation",()=>{
  const result=settlement({payment:"pay",rules:[{income:"lab",bps:3000,costs:["post"]}]},
    [{id:"post",kind:"expense",name:"Shipping",amount:"50"},{id:"pay",kind:"expense",name:"Payment",amount:"10"}]);
  assert.equal(result.earned,"0");
  assert.equal(result.difference,"-10");
});
