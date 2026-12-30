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
    assert.deepEqual((await api()).body.pending.map((p:{action:string})=>p.action),["deliver","open"]);
    await post({action:"handover",amount:"22500",expected:"22500",version:3});
    await post({action:"close",amount:"22500",expected:"22500",version:4});
    await post({action:"confirm",delivery:3,version:5},"a",today);
    assert.equal((await api()).body.previous,22500);
    assert.deepEqual((await api()).body.pending.map((p:{action:string})=>p.action),["close","open"]);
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

test("managers receive the actual count, float and handoff without posting or deducting twice",async()=>{
  const {api,post,sql,call}=await setup();
  try{
    await post(config,"a",today);
    await post({action:"open",amount:"32500",version:1});
    const opening=(await call("notifications")).body.drawerReview;
    assert.equal(opening.action,"open");
    assert.equal(opening.amount,32500);
    assert.equal(opening.note,undefined);
    const review={action:"confirm",delivery:2,decision:"accepted",version:2};
    for(const role of ["c","b"])assert.equal((await api(review,role)).status,404);
    assert.equal((await api({...review,received:"32500"})).status,400);
    await post(review,"a",today);
    const close={action:"close",amount:"32500",expected:"32500",version:3,note:"Late"};
    for(const reserve of ["32501","-1","bad"])assert.equal((await api({...close,reserve},"c",day)).status,400);
    await post({...close,reserve:"4000"});
    const next=(await api()).body;
    assert.equal(next.previous,4000);
    assert.equal(next.previousDecision,null);
    assert.equal(next.lastCount,32500);
    assert.equal(next.pending[0].reserve,4000);
    assert.equal((await call("notifications")).body.drawerReview.seq,4);
    const receive={...review,delivery:4,version:4,note:"Received at desk"};
    const results=await Promise.all([api(receive),api(receive)]);
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    assert.equal((await api({...receive,version:5})).status,409);
    const closed=(await api(undefined,"c",day)).body;
    assert.equal(closed.events[0].received,null);
    assert.equal(closed.events[1].received,28500);
    assert.equal(closed.events[1].reviewer,"Owner");
    assert.equal(closed.events[1].reviewNote,"Received at desk");
    assert.equal(closed.changed,false);
    assert.equal(closed.expected,"32500");
    assert.equal((await call("notifications")).body.drawerReview,null);
    assert.equal((await api()).body.previousDecision,"accepted");
    await post({action:"open",amount:"4000",version:5},"c",today);
    const opened=(await api()).body;
    assert.equal(opened.expected,"4000");
    assert.equal(opened.summary.sales,"0");
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()?.n,0);
  }finally{sql.close();}
});

test("a manager can specify a different split or dispute with a note. Late review keeps the signed opening intact",async()=>{
  const {api,post,sql}=await setup();
  try{
    await post(config,"a",today);
    await post({action:"open",amount:"32500",version:1});
    await post({action:"close",amount:"32500",reserve:"0",expected:"32500",version:2});
    assert.equal((await api()).body.previous,0);
    const review={action:"confirm",delivery:3,decision:"adjusted",version:3};
    assert.equal((await api({...review,received:"28500"})).status,422);
    assert.equal((await api({...review,decision:"disputed",note:" "})).status,422);
    for(const received of ["32501","32500","-10",undefined]){
      assert.equal((await api({...review,received,note:"Test"})).status,400);
    }
    await post({...review,received:"28500",note:"Left 40"},"a",today);
    assert.equal((await api()).body.previous,4000);
    await post({action:"open",amount:"4000",version:4},"c",today);
    const disputed={action:"confirm",delivery:5,decision:"disputed",version:5,note:"Not present"};
    await post(disputed,"a",today);
    const first=(await api()).body.events[0];
    assert.equal(first.confirmed,0);
    assert.equal(first.reviewNote,"Not present");
    assert.equal(first.expected,4000);
    assert.equal(first.received,null);
    await post({action:"deliver",amount:"1000",expected:"4000",version:6},"c",today);
    await post({...disputed,delivery:7,version:7,note:"Did not receive"},"a",today);
    const state=(await api()).body;
    assert.equal(state.events[1].received,0);
    assert.equal(state.expected,"3000");
    assert.equal(state.events[1].decision,"disputed");
    assert.throws(()=>sql.exec("UPDATE reception_events SET note='x'"),/IMMUTABLE/);
  }finally{sql.close();}
});

test("no self-approval, no cross-project review, no retroactive change to a later shift",async()=>{
  const {api,post,sql}=await setup();
  try{
    await post(config,"a",today);
    await post({action:"open",amount:"1000",version:1},"a");
    const review={action:"confirm",delivery:2,decision:"accepted",version:2};
    assert.equal((await api(review)).status,404);
    await post({action:"close",amount:"1000",reserve:"500",expected:"1000",version:2});
    await post({action:"open",amount:"500",version:3},"c",today);
    await post({...review,delivery:3,version:4,decision:"adjusted",received:"300",note:"Only 3"},"a",today);
    assert.equal((await api()).body.events[0].expected,500);
    assert.equal((await api()).body.expected,"500");
    sql.exec("INSERT INTO reception_events(family_id,book_id,effective_date,recorded_at,actor,action,accounts,amount,note) VALUES ('home','two','2024-01-01',1,'c','open','[\"cash\"]',100,'')");
    assert.equal((await api({...review,delivery:6,version:5})).status,404);
  }finally{sql.close();}
});

test("a withdrawal at opening shows the amount taken, never the remaining count, including a partial receipt",async()=>{
  const {api,post,sql,call}=await setup();
  try{
    await post(config,"a",today);
    await post({action:"open",amount:"32500",version:1});
    await post({action:"close",amount:"32500",expected:"32500",version:2});
    assert.equal((await call("sync?from="+today+"&to="+today)).body.revision,3);
    await post({action:"open",amount:"4000",openingReason:"owner_withdrawal",version:3},"c",today);
    const notice=(await call("notifications")).body.drawerReview;
    assert.equal(notice.due,28500);
    assert.equal(notice.amount,4000);
    const review={action:"confirm",decision:"adjusted",note:"Short by five",delivery:4,version:4};
    for(const received of ["0","28500","28501"]){
      assert.equal((await api({...review,received})).status,400);
    }
    await post({...review,received:"28000"},"a",today);
    const view=(await api()).body;
    assert.equal(view.events[0].received,28000);
    assert.equal(view.expected,"4000");
    assert.equal(view.summary.sales,"0");
  }finally{sql.close();}
});

test("unreceived close requires a reason and remains visible without inventing a new count",async()=>{
  const {api,post,sql}=await setup();
  try{
    await post(config,"a",today);
    await post({action:"open",amount:"7500",version:1});
    await post({action:"close",amount:"7500",expected:"7500",reserve:"4000",version:2});
    const review={action:"confirm",decision:"disputed",delivery:3,version:3};
    assert.equal((await api(review)).status,422);
    await post({...review,note:"Not received"},"a",today);
    const state=(await api()).body;
    assert.equal(state.previousDecision,"disputed");
    assert.equal(state.previous,4000);
    const closed=(await api(undefined,"c",day)).body;
    assert.equal(closed.events[1].decision,"disputed");
    assert.equal(closed.events[1].received,0);
    assert.equal(closed.events[1].confirmed,0);
    assert.equal(closed.expected,"7500");
    assert.equal(closed.events[1].reviewNote,"Not received");
  }finally{sql.close();}
});

test("another family administrator sees the same inbox and revocation removes their review authority",async()=>{
  const {api,post,sql,call}=await setup();
  try{
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE family_id='home' AND user_id='b'");
    await post(config,"a",today);
    await post({action:"open",amount:"4000",version:1},"c",today);
    await post({action:"fund",amount:"500",expected:"4000",version:2,note:"Extra change"},"c",today);
    assert.equal((await call("notifications","GET",undefined,"b")).body.drawerReview.seq,3);
    await post({action:"confirm",decision:"accepted",delivery:3,version:3},"b",today);
    const state=(await api()).body;
    assert.equal(state.events[1].received,null);
    assert.equal(state.events[1].reviewer,"Reader");
    assert.equal(state.expected,"4500");
    assert.equal(state.pending.length,1);
    assert.equal(state.pending[0].seq,2);
    sql.exec("UPDATE family_memberships SET revoked_at=2 WHERE family_id='home' AND user_id='b'");
    assert.equal((await api({action:"confirm",decision:"accepted",delivery:2,version:4},"b")).status,404);
    assert.equal((await call("notifications","GET",undefined,"b")).status,404);
  }finally{sql.close();}
});

test("one drawer: general bulk purchase, one unit used and a paid delivery affect cash exactly once",async()=>{
  const {sql,api,call,post}=await setup();
  try{
    sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','stock','Stock','expense'),('home','one','pay','Fees','expense')`);
    await post(config,"a",today);
    await post({action:"open",amount:"10000",version:1},"c",today);
    const expected=async()=>(await api(undefined,"c",today)).body.expected;
    const {body:{id}}=await call("inventory","POST",{sku:"TC",unit:"unidad",minimumMilli:"0",name:"Modelo cobre"});
    const fees="fees?cashId=cash&month="+today.slice(0,7);
    const settlements=fees+"&mode=settlements&from="+today+"&to="+today;
    assert.equal((await call(fees,"POST",{revision:0,currency:"USD",payment:"pay",rules:[
      {income:"income",bps:5000,costs:["expense","stock"]}]})).status,201);
    const record=async(amountMinor:string,cashAccountId:string,categoryAccountId:string,actor:string,extra:object={})=>{
      const entry=await call("entries","POST",{kind:categoryAccountId==="income"?"income":"expense",categoryAccountId,
        cashAccountId,amountMinor,currency:"USD",effectiveDate:today,
        payments:[{method:"cash",amountMinor,accountId:cashAccountId}],...extra},actor,crypto.randomUUID());
      assert.equal(entry.status,201,JSON.stringify(entry.body));
      return entry.body.entry.id;
    };
    const purchase=await record("5000","general","stock","a",{purchaseItemId:id,purchaseQuantity:"4"});
    assert.equal(await expected(),"5000");
    assert.equal((await call("inventory/"+id,"PATCH",{revision:2,servicePrice:"1250"})).status,200);
    const visit=await record("3500","cash","income","c",{attendanceRecord:true,supplies:[{itemId:id,quantityMilli:"1000",version:3}]});
    assert.equal(await expected(),"8500");
    assert.equal((await call("inventory")).body.items[0].stockMilli,"3000");
    const delivery=await record("750","general","expense","c");
    assert.equal(await expected(),"7750");
    const {services,expenses,seq}=(await call(settlements)).body;
    assert.equal(services[0].id,visit);
    assert.deepEqual(expenses.map((e:{id:string})=>e.id),[delivery]);
    const approve=(source:string)=>call(settlements,"POST",{seq,revision:1,currency:"USD",action:"approve",note:"",
      items:[{id:visit,bps:5000,reason:"",costs:[...services[0].costs,{source,label:"Moto",amount:"750"}]}],
      expected:"750"},"a",crypto.randomUUID());
    assert.equal((await approve(purchase)).body.code,"FEE_COST");
    assert.equal((await approve(delivery)).status,201);
    assert.equal(await expected(),"7750");
    const state=(await call(settlements)).body;
    assert.equal(state.earned,"750");
    assert.equal((await call(settlements,"POST",{seq:state.seq,revision:1,currency:"USD",action:"pay",method:"cash",
      day:today,amount:"750",note:"Pago de honorarios"},"a","payment123")).status,201);
    assert.equal(await expected(),"7000");
    assert.equal((await call("summary?from="+today+"&to="+today)).body.expenseMinor,"6500");
  }finally{sql.close();}
});
