import assert from "node:assert/strict";
import {test} from "node:test";
import {adapter,fixture} from "./planning-fixture.ts";
import {consolidationRoute} from "../src/consolidation.ts";
import {consolidationFinanceSql} from "../src/consolidation-finance.ts";
const {validateFinancing,financingCsv,financingRows}=await import("../public/consolidation-finance.js" as string);
const {buildTableXlsx}=await import("../public/report-export.js" as string);

async function setup(){
  const {sql,call}=await fixture();
  const db=adapter(sql);
  sql.exec(`
    INSERT INTO books(family_id,id,kind,name,currency,time_zone)
      VALUES('home','extra','project','Other currency','MXN','UTC');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','extra','cash','Money','cash'),('home','two','cash','Bank','cash');
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);`);
  const contract=sql.prepare(`INSERT INTO finance_contracts VALUES
    (?,?,?,?,?,'Bank',?,'2024-01-01',100000,?,?,NULL,?,1,?,'digest')`);
  contract.run("home","one","loan","borrowed","=Example","USD",null,null,"a","loan");
  contract.run("home","two","loan","lent","Receivable","USD",null,null,"a","loan");
  contract.run("home","one","card","card","Card","USD",15,25,"a","card");
  contract.run("home","extra","loan","borrowed","Pesos","MXN",null,null,"a","loan");
  contract.run("away","one","loan","borrowed","Other family","USD",null,null,"c","loan");
  const insert=sql.prepare(`INSERT INTO finance_events
    (family_id,book_id,id,contract_id,sequence,currency,operation,effective_date,recorded_at,actor_id,reason,
    idempotency_key,fingerprint,principal_minor,interest_minor,fee_minor,cash_account_id,method,interest_category_id,
    purchase_account_id,local_today,obligation_id,obligation_revision,reversal_of_event_id)
    VALUES ('home',?,?,?,?,?,?,?,1738411200000,'a','Historical',?,?,?, ?,0,?,?,?,?,'2025-02-01',?,?,?)`);
  for(const [book,currency,amount] of [["one","USD",50000],["two","USD",12000],["extra","MXN",900]] as const)
    insert.run(book,"e1","loan",1,currency,"disbursement","2024-01-01","e1","a".repeat(64),amount,0,"cash","transfer",null,null,null,null,null);
  sql.exec(`
    INSERT INTO obligations VALUES
      ('home','one','due','payable','loan','Bank',11000,'2024-02-01','','a',1,'due'),
      ('home','two','due','receivable','loan','Bank',4000,'2024-02-01','','a',1,'due'),
      ('home','one','ordinary','payable','invoice','Vendor',3000,'2024-02-01','','a',1,'ordinary'),
      ('home','one','future','payable','other','Vendor',7000,'2024-04-01','','a',1,'future'),
      ('home','two','other','receivable','invoice','Customer',1600,'2024-02-01','','a',1,'customer');
    INSERT INTO finance_schedule_links VALUES ('home','one','due','loan'),('home','two','due','loan');`);
  insert.run("one","e2","loan",2,"USD","payment","2024-02-10","e2","b".repeat(64),5000,500,"cash","deposit","expense",null,"due",1,null);
  insert.run("one","e3","loan",3,"USD","payment","2024-03-10","e3","c".repeat(64),5000,500,"cash","deposit","expense",null,"due",2,"e2");
  insert.run("one","e4","card",1,"USD","purchase","2024-02-01","e4","d".repeat(64),2000,0,null,null,null,"expense",null,null,null);
  insert.run("one","e5","card",2,"USD","charge","2024-02-02","e5","e".repeat(64),0,100,null,null,"expense",null,null,null,null);
  const receipt=await call("entries","POST",{currency:"USD",kind:"expense",amountMinor:"1000",effectiveDate:"2024-02-15",
    lateReason:"Historical posting",cashAccountId:"cash",categoryAccountId:"expense",note:"Goods"});
  const id=receipt.body.entry.id;
  sql.prepare("INSERT INTO obligation_events VALUES('home','one','ordinary',2,'payment',?,NULL,NULL,'a',1)").run(id);
  assert.equal((await call("entries/"+id+"/reverse","POST",{effectiveDate:"2024-03-02",reason:"Correction"},"a","rev")).status,201);
  async function read(to="2024-02-29",actor="a",from=to){
    const url="https://app.test/api/v1/reports/summary?financing=1&familyId=home&from="+from+"&to="+to;
    const res=await consolidationRoute(new Request(url,{headers:{cookie:"__Host-finansas_session="+actor.repeat(64)}}),db,new Headers());
    assert.ok(res);
    return {status:res.status,...await res.json()};
  }
  return {sql,read};
}

test("contract stock is cumulative through end date, group by currency, with separate unpaid schedules and obligations",async()=>{
  const {sql,read}=await setup();
  try{
    const before=sql.prepare("SELECT total_changes() n").get()?.n;
    const feb=await read();
    assert.equal(feb.status,200);
    assert.deepEqual(feb,await read("2024-02-29","b","2024-01-01"));
    assert.equal(sql.prepare("SELECT total_changes() n").get()?.n,before);
    const [mx,usd]=feb.groups;
    assert.equal(mx.currency,"MXN");
    assert.equal(mx.liabilityMinor,"900");
    assert.equal(usd.contracts.length,3);
    assert.equal(usd.assetMinor,"12000");
    assert.equal(usd.liabilityMinor,"47100");
    assert.equal(usd.installmentsOutMinor,"5500");
    assert.equal(usd.installmentsInMinor,"4000");
    assert.equal(usd.payableMinor,"2000");
    assert.equal(usd.receivableMinor,"1600");
    const jan=(await read("2024-01-31")).groups[1];
    assert.equal(jan.liabilityMinor,"50000");
    assert.equal(jan.installmentsOutMinor,"0");
    const march=(await read("2024-03-31")).groups[1];
    assert.equal(march.liabilityMinor,"52100");
    assert.equal(march.installmentsOutMinor,"11000");
    assert.equal(march.payableMinor,"3000");
    assert.equal((await read("2024-04-01")).groups[1].payableMinor,"10000");
    const early=(await read("2023-12-31")).groups;
    assert.equal(early[0].contracts.length,0);
    assert.equal(early[1].assetMinor,"0");
  }finally{sql.close();}
});

test("denies cashiers, ignores archived books and prevents partial reports",async()=>{
  const {sql,read}=await setup();
  try{
    assert.equal((await read(undefined,"x")).status,401);
    assert.equal((await read(undefined,"c")).status,404);
    sql.exec("UPDATE books SET archived_at=1 WHERE id='two'");
    assert.equal((await read()).groups[1].assetMinor,"0");
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+consolidationFinanceSql).all().map(r=>r.detail).join("\n");
    assert.match(plan,/finance_by_date/);
    assert.match(plan,/obligations_by_due/);
    sql.exec(`WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<100)
      INSERT INTO books(family_id,id,name,kind,currency,time_zone)
      SELECT 'home','b'||i,'Space'||i,'project','USD','UTC' FROM n`);
    assert.equal((await read()).code,"CONSOLIDATION_CAPACITY");
  }finally{sql.close();}
});

test("export validates totals, rejects duplicate contracts and protects CSV cells",async()=>{
  const {sql,read}=await setup();
  try{
    const result=await read();
    const validate=()=>validateFinancing(result,"2024-02-29",["USD","MXN"]);
    assert.equal(validate(),result);
    assert.match(financingCsv(result,"es"),/"'=Example"/);
    assert.match(financingCsv(result,"en"),/471\.00/);
    assert.ok(buildTableXlsx(financingRows(result,"es")).size>500);
    result.groups[1].assetMinor="5";
    assert.throws(validate,/INVALID_FINANCING/);
    result.groups[1].assetMinor="12000";
    result.groups[1].contracts.push(result.groups[1].contracts[0]);
    assert.throws(validate,/INVALID_FINANCING/);
  }finally{sql.close();}
});
