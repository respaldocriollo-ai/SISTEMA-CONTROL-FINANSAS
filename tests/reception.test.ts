import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {receptionRoute} from "../src/reception.ts";

const today=new Date().toISOString().slice(0,10);
const day="2024-02-29";
const config={action:"configure",accounts:["general","cash","second"],version:0};
async function setup(){
  const {sql,call}=await fixture(),db=adapter(sql);
  sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
    ('home','one','general','Reception','cash'),('home','one','second','Room B','cash'),
    ('home','one','bank','Bank','cash'),('home','one','income','Visit','income');
    INSERT INTO cashier_grants VALUES('g','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES('g','home','one','cash'),('g','home','one','second'),
      ('g','home','one','general'),('g','home','one','expense'),('g','home','one','income');`);
  async function api(body?:unknown,user="a",date=today,origin="https://app.test"){
    const res=await receptionRoute(new Request("https://app.test/api/v1/books/one/reception?familyId=home&date="+date,{
      method:body?"POST":"GET",body:JSON.stringify(body),headers:{origin,"content-type":"application/json",
        cookie:"__Host-finansas_session="+user.repeat(64)}}),db,new Headers());
    assert.ok(res);
    return {status:res.status,body:await res.json()};
  }
  async function post(body:object,user="c",date=day){
    const out=await api({note:"Delayed",...body},user,date);
    assert.equal(out.status,201,JSON.stringify(out.body));
    return out.body.seq;
  }
  return {api,post,sql,call};
}

test("drawer follows actual cash, including two professionals, mixed payments, general expenses and physical handover",async()=>{
  const {api,post,call,sql}=await setup();
  try {
    assert.equal((await api()).body.version,0);
    await post(config,"a",today);
    await post({action:"open",amount:"2500",version:1});
    const state=async()=> (await api(undefined,"c",day)).body;
    assert.equal((await state()).expected,"2500");
    const write=async(accountId:string,cash:string,other="0",expense=false)=>{
      const payments=[{method:"cash",amountMinor:cash,accountId}];
      if(other!=="0")payments.push({method:"transfer",amountMinor:other,accountId});
      const r=await call("entries","POST",{kind:expense?"expense":"income",cashAccountId:accountId,
        categoryAccountId:expense?"expense":"income",effectiveDate:day,lateReason:"Test",payments,
        amountMinor:String(Number(cash)+Number(other)),currency:"USD"},"a",crypto.randomUUID());
      assert.equal(r.status,201);
    };
    await write("cash","18000","12000");
    await write("second","21000");
    await write("general","4000","0",true);
    await write("bank","90000");
    assert.equal((await state()).expected,"37500");
    assert.equal((await api({action:"close",amount:"2500",expected:"2500",version:2,note:"late"},"c",day)).status,409);
    await post({action:"deliver",amount:"15000",version:2,expected:"37500"});
    const hand=await state();
    assert.equal(hand.expected,"22500");
    assert.deepEqual(hand.pending,[]);
    assert.equal((await api()).body.pending.length,1);
    await post({action:"handover",amount:"22500",expected:"22500",version:3});
    await post({action:"close",amount:"22500",expected:"22500",version:4});
    await post({action:"confirm",delivery:3,version:5},"a",today);
    assert.equal((await api()).body.previous,22500);
    assert.deepEqual((await api()).body.pending,[]);
    assert.equal((await api({action:"open",amount:"20000",version:6},"c")).status,422);
    await post({action:"open",amount:"22500",version:6},"c",today);
    assert.equal((await api()).body.expected,"22500");
    await write("cash","1000");
    assert.equal((await state()).expected,"22500");
    assert.equal((await state()).changed,true);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()?.n,5);
  } finally{sql.close();}
});

test("drawer protects scope, duplicates, zero opening, stale revisions and archive during use",async()=>{
  const {api,post,sql}=await setup();
  try{
    assert.equal((await api(undefined,"b")).status,404);
    assert.equal((await api(config,"c")).status,404);
    assert.equal((await api(config,"a",today,"https://other.test")).status,403);
    assert.equal((await api({...config,accounts:["cash","cash"]})).status,400);
    assert.equal((await api({...config,accounts:["expense"]})).status,409);
    await post(config,"a",today);
    const open={action:"open",amount:"0",version:1};
    assert.equal((await api(open,"c",day)).status,422);
    const race=await Promise.all([api(open,"c"),api(open,"c")]);
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
    assert.equal((await api({...config,version:2})).status,409);
    const fund={action:"fund",amount:"3000",version:2,expected:"0",note:"Float"};
    await post(fund,"c",today);
    assert.equal((await api(fund,"c")).status,409);
    assert.equal((await api({...fund,action:"deliver",amount:"3100",version:3,expected:"3000"},"c")).status,409);
    assert.equal((await api({action:"close",amount:"2900",expected:"3000",version:3},"c")).status,422);
    assert.throws(()=>sql.exec("UPDATE ledger_accounts SET archived_at=10 WHERE id='general'"),/RECEPTION_ACCOUNT/);
    assert.throws(()=>sql.exec("DELETE FROM reception_events"),/IMMUTABLE/);
    sql.exec("UPDATE cashier_grants SET revoked_at=2 WHERE id='g'");
    assert.equal((await api(undefined,"c")).status,404);
    assert.equal((await api()).body.expected,"3000");
  }finally{sql.close();}
});

test("partial grants cannot inspect or change a drawer and managers get private notices for discrepancies",async()=>{
  const {api,post,sql,call}=await setup();
  try{
    await post({...config,accounts:["general","cash","bank"]},"a",today);
    assert.deepEqual((await api(undefined,"c")).body,{restricted:true});
    assert.equal((await api({action:"open",amount:"0",version:1},"c")).status,404);
    await post({action:"open",amount:"500",version:1},"a",today);
    await post({action:"close",amount:"400",expected:"500",version:2,note:"Private text"},"a",today);
    const feed=(await call("notifications")).body.notifications;
    assert.equal(feed[0].kind,"drawer_difference");
    assert.doesNotMatch(JSON.stringify(feed),/Private text/);
    assert.equal((await call("notifications","GET",undefined,"c")).status,404);
    assert.equal((await call("sync?from="+today+"&to="+today)).body.revision,3);
  } finally {sql.close();}
});

test("opening uses the physical count once, classifies differences and never creates income",async()=>{
  const {api,post,sql,call}=await setup();
  try{
    await post(config,"a",today);
    await post({action:"open",amount:"2500",version:1});
    await post({action:"close",amount:"2500",expected:"2500",version:2});
    const opening={action:"open",amount:"7500",version:3};
    const attempt=(options:object)=>api({...opening,...options},"c");
    assert.equal((await attempt({added:"5000"})).status,400);
    assert.equal((await attempt({amount:undefined})).status,400);
    for(const openingReason of [null,"deposit","shortage","owner_withdrawal","typo"]){
      assert.equal((await attempt({openingReason,expected:"7500",note:"Text"})).status,422);
    }
    assert.equal((await attempt({openingReason:"other",note:" "})).status,422);
    assert.equal((await attempt({openingReason:"owner_fund"})).status,201);
    const day2=(await api()).body;
    assert.equal(day2.expected,"7500");
    assert.equal(day2.events[0].expected,2500);
    assert.equal(day2.events[0].amount,7500);
    assert.equal(day2.events[0].openingReason,"owner_fund");
    assert.equal(day2.summary.sales,"0");
    assert.equal((await attempt({openingReason:"owner_fund"})).status,409);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()?.n,0);
    assert.equal((await call("notifications")).body.notifications[0].kind,"drawer_difference");
    await post({action:"close",expected:"7500",amount:"7500",version:4},"c",today);
    assert.equal((await api()).body.expected,"7500");
  }finally{sql.close();}
});

for(const [count,reason] of [["2500",null],["0","owner_withdrawal"],["2400","shortage"],["2600","other"]]){
  test("count after a previous close with a discrepancy: "+count+" "+reason,async()=>{
    const {api,post,sql}=await setup();
    try{
      await post(config,"a",today);
      await post({action:"open",amount:"2700",version:1});
      await post({action:"close",amount:"2500",expected:"2700",version:2});
      const opening={action:"open",amount:count,version:3};
      if(reason===null)assert.equal((await api({...opening,openingReason:"surplus"},"c")).status,400);
      if(Number(count)<2500)assert.equal((await api({...opening,openingReason:"owner_fund"},"c")).status,422);
      assert.equal((await api({...opening,openingReason:reason,note:reason==="other"?"Correction":""},"c")).status,201);
      const state=(await api()).body;
      assert.equal(state.events[0].expected,2500);
      assert.equal(state.expected,count);
      assert.equal(state.events[0].openingReason,reason);
      assert.equal(state.summary.sales,"0");
    }finally{sql.close();}
  });
}
