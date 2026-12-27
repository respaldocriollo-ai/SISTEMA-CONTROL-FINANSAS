import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {accountStatementRoute,accountStatementSql} from "../src/account-statement.ts";
import {financeEventRoute} from "../src/finance-events.ts";

const origin="https://app.test";
const period="from=2024-02-01&to=2024-02-29";
const expense={currency:"USD",kind:"expense",amountMinor:"1000",effectiveDate:"2024-01-31",
  lateReason:"Historical posting",cashAccountId:"cash",categoryAccountId:"expense",note:"Private note"};

async function setup(){
  const {sql,call}=await fixture();
  const db=adapter(sql);
  sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
    ('home','one','bank','Bank','cash'),('home','two','cash','Shop','cash'),('away','one','cash','Other','cash')`);
  async function read(account="cash",actor="a",query=period,method="GET",book="one"){
    const url=origin+"/api/v1/books/"+book+"/accounts/"+account+"/statement?familyId=home&"+query;
    const res=await accountStatementRoute(new Request(url,{method,headers:{cookie:"__Host-finansas_session="+actor.repeat(64)}}),
      db,new Headers());
    assert.ok(res);
    return {status:res.status,...await res.json()};
  }
  return {sql,db,call,read};
}

test("statement counts each tender, internal transfer and reversal once, with effective date and stable balance",async()=>{
  const {sql,call,read}=await setup();
  try{
    assert.equal((await call("entries","POST",expense)).status,201);
    const mixed={...expense,effectiveDate:"2024-02-01",payments:[
      {method:"cash",amountMinor:"200",accountId:"cash"},{method:"deposit",amountMinor:"600",accountId:"bank"},
      {method:"transfer",amountMinor:"200",accountId:"cash"}]};
    const receipt=await call("entries","POST",mixed,"a","mix");
    assert.equal(receipt.status,201,JSON.stringify(receipt));
    const id=receipt.body.entry.id;
    assert.equal((await call("transfers","POST",{currency:"USD",amountMinor:"50",effectiveDate:"2024-02-02",
      fromAccountId:"bank",toAccountId:"cash",lateReason:"Historical posting"})).status,201);
    assert.equal((await call("entries/"+id+"/reverse","POST",{effectiveDate:"2024-02-29",reason:"Correction"},"a","undo")).status,201);
    assert.equal((await call("entries","POST",{...expense,effectiveDate:"2024-03-01"},"a","march")).status,201);
    const result=await read();
    assert.equal(result.openingMinor,"-1000");
    assert.equal(result.inflowMinor,"450");
    assert.equal(result.outflowMinor,"400");
    assert.equal(result.netMinor,"50");
    assert.equal(result.closingMinor,"-950");
    assert.deepEqual(result.lines.map((r:{balanceMinor:string})=>r.balanceMinor),["-1200","-1400","-1350","-1150","-950"]);
    assert.equal(result.lines[1].ordinal,2);
    assert.equal(result.lines[1].method,"transfer");
    assert.equal(result.lines[2].operation,"transfer_in");
    assert.equal(result.lines[2].description,"Bank");
    assert.equal(result.lines[4].reversalOf,id);
    assert.equal(result.reconciliation,null);
    assert.ok(!JSON.stringify(result).includes("Private note"));
    const bank=await read("bank");
    assert.equal(bank.lines[0].method,"deposit");
    assert.equal(bank.lines[1].operation,"transfer_out");
    assert.equal(bank.closingMinor,"-50");
    assert.equal((await read("cash","b",period,"GET","two")).lines.length,0);
  }finally{sql.close();}
});

test("latest exact reconciliation distinguishes starting difference, late movement and original variance",async()=>{
  const {sql,read}=await setup();
  try{
    sql.exec(`INSERT INTO account_reconciliations VALUES
      ('home','one','old','cash','a','2024-02-01','2024-02-29',1,'USD',0,0,0,0,'','o','h'),
      ('home','one','new','cash','a','2024-02-01','2024-02-29',2,'USD',100,100,0,0,'','n','h'),
      ('home','one','other','cash','a','2024-02-15','2024-02-29',3,'USD',0,0,0,0,'','x','h');
    INSERT INTO journal_transfers VALUES
      ('home','one','t','a','2024-02-15',4,'USD',25,'cash','bank','',NULL,'k','h');`);
    const changes=()=>sql.prepare("SELECT total_changes() n").get()?.n;
    const before=changes();
    assert.deepEqual((await read()).reconciliation,{id:"new",createdAt:2,statementOpeningMinor:"100",
      statementClosingMinor:"100",originalVarianceMinor:"0",openingDifferenceMinor:"100",
      closingDifferenceMinor:"125",varianceMinor:"25",laterMovements:1});
    assert.equal(changes(),before);
    assert.equal((await read("cash","b","from=2024-02-01&to=2024-02-28")).reconciliation,null);
  }finally{sql.close();}
});

test("financing reports the cash leg only, including interest, fees and reverse signs",async()=>{
  const {sql,call,db,read}=await setup();
  try{
    const {body:{id}}=await call("finance/contracts","POST",{currency:"USD",kind:"borrowed",name:"Equipment",
      counterparty:"Bank",startDate:"2024-01-01",limitMinor:"100000"});
    async function submit(sequence:number,body:object){
      const res=await financeEventRoute(new Request(origin+"/api/v1/books/one/finance/contracts/"+id+"/events?familyId=home",
        {method:"POST",headers:{origin,cookie:"__Host-finansas_session="+"a".repeat(64),
          "content-type":"application/json","idempotency-key":"f"+sequence},
          body:JSON.stringify({currency:"USD",effectiveDate:"2024-02-0"+sequence,sequence,reason:"Historic payment",...body})}),db,new Headers());
      assert.ok(res);
      const data=await res.json();
      assert.equal(res.status,201,JSON.stringify(data));
      return data.id;
    }
    await submit(1,{operation:"disbursement",cashId:"cash",method:"transfer",principalMinor:"100000"});
    const payment=await submit(2,{operation:"payment",principalMinor:"10000",interestMinor:"1000",feeMinor:"100",
      cashId:"cash",method:"deposit",interestId:"expense",feeId:"expense"});
    await submit(3,{reversalOf:payment});
    const result=await read();
    assert.equal(result.lines.length,3);
    assert.equal(result.lines[0].description,"Equipment");
    assert.equal(result.lines[1].signedMinor,"-11100");
    assert.equal(result.lines[2].reversalOf,payment);
    assert.equal(result.lines[2].signedMinor,"11100");
    const expected=sql.prepare("SELECT SUM(signed_minor) n FROM cash_lines_v2 WHERE ledger_account_id='cash'").get()?.n;
    assert.equal(result.closingMinor,String(expected));
  }finally{sql.close();}
});

test("statements require family read access, cash account and unambiguous period",async()=>{
  const {sql,read}=await setup();
  try{
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await read("cash","x")).status,401);
    assert.equal((await read("cash","c")).status,404);
    assert.equal((await read("expense")).status,404);
    assert.equal((await read("cash","a",period,"POST")).status,405);
    for(const query of ["from=2024-02-30&to=2024-03-01","from=2024-01-01&to=2025-01-01",period+"&from=2024-02-01",
      "from=2024-02-02&to=2024-02-01",period+"&familyId=away"]) assert.equal((await read("cash","a",query)).status,400);
    sql.exec("UPDATE ledger_accounts SET archived_at=1 WHERE id='cash'");
    assert.equal((await read("cash","b")).archived,true);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.equal((await read("cash","b")).status,200);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await read("cash","b")).status,404);
  }finally{sql.close();}
});

test("indexed history and period limits reject partial statements while retaining precise opening balances",async()=>{
  const {sql,read}=await setup();
  try{
    const plan=sql.prepare("EXPLAIN QUERY PLAN "+accountStatementSql).all().map(r=>r.detail).join("\n");
    for(const index of ["journal_payments_by_account","journal_transfers_by_account","journal_transfers_to_account","finance_by_cash"])
      assert.ok(plan.includes(index));
    const grow=sql.prepare(`WITH RECURSIVE seq(n) AS (SELECT ? UNION ALL SELECT n+1 FROM seq WHERE n<?)
      INSERT INTO journal_transfers SELECT 'home','one','t'||n,'a',?,n,'USD',1000000000000,'bank','cash','',NULL,'k'||n,'h' FROM seq`);
    grow.run(1,9999,"2024-01-01");
    grow.run(10000,10499,"2024-02-01");
    const exact=await read();
    assert.equal(exact.lines.length,500);
    assert.equal(exact.openingMinor,"9999000000000000");
    assert.equal(exact.closingMinor,"10499000000000000");
    grow.run(10500,10500,"2024-02-01");
    assert.equal((await read()).code,"STATEMENT_CAPACITY");
    grow.run(10501,20001,"2024-01-01");
    assert.equal((await read("cash","a","from=2024-03-01&to=2024-03-01")).code,"STATEMENT_CAPACITY");
  }finally{sql.close();}
});

test("statement exports check each running balance, identities, scope and bank differences",async()=>{
  const {checkStatement,statementFile}=await import("../public/account-statement.js" as string);
  const {sql,call,read}=await setup();
  try{
    await call("entries","POST",{...expense,effectiveDate:"2024-02-01"});
    const result=await read();
    const scope={bookId:"one",accountId:"cash",from:"2024-02-01",to:"2024-02-29",currency:"USD"};
    checkStatement(result,scope);
    for(const locale of ["es","en"]){
      const bytes=Buffer.from(await statementFile(result,scope,locale,"xlsx").arrayBuffer());
      assert.ok(bytes.includes("<v>-10.00</v>"));
      assert.ok(!bytes.includes("Private note"));
      assert.equal(statementFile(result,scope,locale,"pdf").type,"application/pdf");
    }
    const row=result.lines[0];
    for(const patch of [{bookId:"two"},{accountId:"bank"},{currency:"PEN"},{lines:[row,row]},
      {lines:[{...row,balanceMinor:"0"}]},{inflowMinor:"1"},{closingMinor:"0"},
      {reconciliation:{statementOpeningMinor:"0",statementClosingMinor:"0"}}]){
      assert.throws(()=>statementFile({...result,...patch},scope,"es","xlsx"),/STATEMENT_MISMATCH/);
    }
  }finally{sql.close();}
});

test("packed statement rows retain quoted labels and exclude comments",async()=>{
  const {sql,read,call}=await setup();
  try{
    const name='Año "2026" · ]}, { "lines": [1]';
    sql.prepare("UPDATE ledger_accounts SET name=? WHERE family_id='home' AND book_id='one' AND id='expense'").run(name);
    assert.equal((await call("entries","POST",{...expense,effectiveDate:"2024-02-01"})).status,201);
    const result=await read();
    assert.equal(result.lines.length,1);
    assert.equal(result.lines[0].description,name);
    assert.doesNotMatch(JSON.stringify(result),/Private note/);
    assert.equal(result.closingMinor,"-1000");
  }finally{sql.close();}
});
