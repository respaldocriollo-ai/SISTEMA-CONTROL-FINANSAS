// Synthetic HTTP operations against cash-cut-concurrency-local's disposable Worker.
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {tokenHash} from "../src/identity/crypto.ts";

export async function cashLoadFixture(now, boxes, visits) {
  assert.ok(Number.isInteger(boxes) && boxes>=2 && boxes<=12);
  assert.ok(Number.isInteger(visits) && visits>=1 && visits<=96);
  const staff=[];
  let seed="";
  for(let i=0;i<boxes;i++){
    const user="staff-"+i, grant="staff-grant-"+i, account="register-"+i;
    const token=randomBytes(32).toString("hex");
    staff.push({account,token});
    seed+=`
      INSERT INTO users(id,username,password_verifier) VALUES ('${user}','${user}','fixture-verifier');
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind)
        VALUES ('cash-test-family','cash-test-book','${account}','${account}','cash');
      INSERT INTO cashier_grants(id,family_id,book_id,user_id,granted_by,created_at)
        VALUES ('${grant}','cash-test-family','cash-test-book','${user}','cash-test-owner',${now});
      INSERT INTO cashier_accounts(grant_id,family_id,book_id,account_id) VALUES
        ('${grant}','cash-test-family','cash-test-book','${account}'),
        ('${grant}','cash-test-family','cash-test-book','fees');
      INSERT INTO sessions(token_hash,user_id,created_at,expires_at)
        VALUES ('${await tokenHash(token)}','${user}',${now},${now+3600000});`;
  }
  async function run(origin,request,today){
    assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
    const base=origin+"/api/v1/books/cash-test-book/";
    const times={}, ids=new Set(), closures=new Set();
    const methods=["cash","transfer","deposit","credit_card","debit_card","other"];
    const fields=["cashNetMinor","transferNetMinor","depositNetMinor","creditCardNetMinor","debitCardNetMinor","otherNetMinor"];
    await Promise.all(staff.map(async({account,token},i)=>{
      const headers={origin,cookie:"__Host-finansas_session="+token,"content-type":"application/json"};
      const expected=methods.map(()=>0);
      async function call(group,route,status,body,key){
        const start=performance.now();
        const result=await request(base+route,{headers:key?{...headers,"idempotency-key":key}:headers,
          ...(body?{method:"POST",body:JSON.stringify(body)}:{})});
        (times[group]??=[]).push(performance.now()-start);
        assert.equal(result.status,status,group+" "+result.status+" "+(result.body.code??""));
        return result.body;
      }
      const report=a=>"cash-cut-report?familyId=cash-test-family&accountId="+a+"&from="+today+"&to="+today;
      const other=staff[(i+1)%boxes].account;
      await call("denied",report(other),404);
      const local=new Set();
      for(let j=0;j<visits;j++){
        const amount=1000+i*100+j;
        const payments=[];
        const add=(k,n)=>{expected[k]+=n;payments.push({accountId:account,method:methods[k],amountMinor:String(n)});};
        if(j%7===0){add(0,300);add(1,amount-300);}else add(j%methods.length,amount);
        const body={kind:"income",effectiveDate:today,currency:"USD",amountMinor:String(amount),
          cashAccountId:account,categoryAccountId:"fees",attendanceRecord:true,note:"SYNTHETIC_ONLY",payments};
        const submit=type=>call(type,"entries?familyId=cash-test-family",201,body,"multi-visit-"+i+"-"+String(j).padStart(4,"0"));
        const rows=await Promise.all(j%7===0?[submit("write"),submit("retry")]:[submit("write")]);
        const id=rows[0].entry.id;
        assert.ok(id && !ids.has(id) && rows.every(r=>r.entry.id===id));
        ids.add(id);local.add(id);
      }
      const route="cash-closure?familyId=cash-test-family&accountId="+account+"&date="+today;
      const close=()=>call("close",route,201,{date:today,openingCashMinor:"500",countedCashMinor:String(500+expected[0]),note:"QA"});
      const [a,b]=await Promise.all([close(),close()]);
      assert.ok(a.closure.id && a.closure.id===b.closure.id && !closures.has(a.closure.id));
      closures.add(a.closure.id);
      const {closure}=await call("readClose",route,200);
      assert.equal(closure.id,a.closure.id);
      assert.equal(closure.differenceMinor,"0");
      assert.deepEqual(fields.map(k=>closure[k]),expected.map(String));
      const result=await call("report",report(account),200);
      assert.ok(!JSON.stringify(result).includes("SYNTHETIC_ONLY"));
      assert.equal(result.attendances.length,visits);
      assert.deepEqual(new Set(result.attendances.map(a=>a.id)),local);
      const paid=methods.map(()=>0);
      for(const row of result.attendances)for(const p of row.payments){
        const k=methods.indexOf(p.method); assert.ok(k>=0); paid[k]+=Number(p.amountMinor);
      }
      assert.deepEqual(paid,expected);
      await call("denied",report(other),404);
    }));
    assert.equal(ids.size,boxes*visits);assert.equal(closures.size,boxes);
    const metrics=Object.fromEntries(Object.entries(times).map(([key,values])=>{
      values.sort((a,b)=>a-b);
      return [key,{n:values.length,p95Ms:Math.round(values[Math.ceil(values.length*.95)-1]),maxMs:Math.round(values.at(-1))}];
    }));
    console.log(JSON.stringify({syntheticLocalHttp:true,boxes,visits,entries:ids.size,closures:closures.size,metrics}));
  }
  return {seed,run};
}
