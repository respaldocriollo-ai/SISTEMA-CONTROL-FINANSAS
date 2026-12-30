import assert from "node:assert/strict";
import {test} from "node:test";
import {fixture} from "./planning-fixture.ts";
import {distributeCosts} from "../public/fee-allocation.js";

async function setup(){
  const {call,sql}=await fixture();
  sql.exec(`INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
    ('home','one','visit','Campaña','income'),('home','one','other','Otros','income');
    INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('g','home','one','cash'),('g','home','one','visit');`);
  const today=new Date().toISOString().slice(0,10);
  const path="fees?cashId=cash&month="+today.slice(0,7);
  const url=path+"&mode=settlements&from="+today+"&to="+today;
  const catalog="inventory?mode=service&cashId=cash&categoryId=visit&date="+today;
  const terms={payment:"expense",currency:"USD",revision:0,rules:[
    {income:"visit",bps:5000,costs:[],template:[{amount:"1000",label:"Estimado"}]}]};
  assert.equal((await call(path,"POST",terms)).status,201);
  async function product(sku:string){
    const create=await call("inventory","POST",{sku,name:"Dispositivo "+sku,unit:"ud",minimumMilli:"0"},"a","item-"+sku);
    const id=create.body.id;
    assert.equal((await call("inventory/"+id+"/movements","POST",{revision:1,kind:"in",quantityMilli:"3000",effectiveDate:today,reason:"Inicial"},"a","in-"+sku)).status,201);
    assert.equal((await call("inventory/"+id,"PATCH",{revision:2,servicePrice:"1250"})).status,200);
    return {itemId:id,version:3,quantityMilli:"1000"};
  }
  const material=await product("T1");
  const sale=(amountMinor="3500")=>({kind:"income",categoryAccountId:"visit",cashAccountId:"cash",currency:"USD",amountMinor,
    effectiveDate:today,attendanceRecord:true,payments:[{method:"cash",accountId:"cash",amountMinor}],supplies:[material]});
  const get=async()=>(await call(url)).body;
  const post=async(body:object,key="visit1")=>call("entries","POST",body,"c",key);
  return {sql,call,get,post,product,sale,url,catalog,today,material};
}
test("campaign amount, frozen supply prices, fee split, draft, and exact cash effects",async()=>{
  const {sql,call,get,post,sale,url,today,material}=await setup();
  try{
    const first=await post(sale());
    assert.equal(first.status,201,JSON.stringify(first.body));
    assert.equal((await call("inventory/"+material.itemId,"PATCH",{revision:4,servicePrice:"900"})).status,200);
    assert.deepEqual(await post(sale()),first);
    assert.equal((await post(sale("5000"),"stale")).body.code,"SUPPLY_CONFLICT");
    const second=await post({...sale("5000"),supplies:[{...material,version:5}]},"visit2");
    assert.equal(second.status,201);
    const {services,seq}=await get();
    assert.equal(services.length,2);
    const items=services.map((s:any)=>({id:s.id,bps:s.bps,reason:"",costs:s.costs}));
    assert.deepEqual(items.map((i:any)=>i.costs.map((c:any)=>c.amount)),[["1250"],["900"]]);
    const record=(changes:object)=>call(url,"POST",{items,action:"draft",seq,revision:1,currency:"USD",note:"",
      shared:[{label:"Gel",amount:"127"}],expected:"3112",...changes},"a",crypto.randomUUID());
    assert.equal((await record({items:[{...items[0],costs:[]}]})).status,422);
    assert.equal((await record({items:[{...items[0],costs:[{...items[0].costs[0],amount:"50"}]}]})).status,422);
    assert.equal((await record({shared:[{label:"Gel",amount:"6351"}]})).status,422);
    const result=await record({});
    assert.equal(result.status,201,JSON.stringify(result.body));
    const detail=(await call(url+"&event="+result.body.id)).body;
    assert.deepEqual(detail.items.map((i:any)=>[i.costs[1].amount,i.base,i.fee]),[["45","2205","1103"],["82","4018","2009"]]);
    assert.equal((await record({seq:(await get()).seq,action:"approve"})).status,201);
    assert.equal((await get()).earned,"3112");
    const summary=(await call("summary?from="+today+"&to="+today)).body;
    assert.equal(summary.incomeMinor,"8500");
    assert.equal(summary.expenseMinor,"0");
    assert.equal((await call("inventory")).body.items[0].stockMilli,"1000");
    assert.throws(()=>sql.exec("UPDATE service_supplies SET unit_cost=1"),/SUPPLY_HISTORY/);
    assert.throws(()=>sql.exec("DELETE FROM service_prices"),/PRICE_HISTORY/);
  }finally{sql.close();}
});
test("cashier gets an authorized picker only. Costs, grants, inactive models and tampering are protected",async()=>{
  const {sql,call,post,sale,url,catalog,material}=await setup();
  try{
    const picker=await call(catalog+"&search=t1","GET",undefined,"c");
    assert.equal(picker.status,200);
    assert.deepEqual(Object.keys(picker.body.items[0]).sort(),["id","name","sku","stockMilli","unit","version"]);
    assert.equal((await call(catalog.replace("visit","other"),"GET",undefined,"c")).status,404);
    for(const actor of ["b","c"]){
      assert.equal((await call("inventory/"+material.itemId,"PATCH",{revision:3,servicePrice:"1500"},actor)).status,404);
      assert.equal((await call(url,"GET",undefined,actor)).status,404);
    }
    assert.equal((await call("inventory","GET",undefined,"b")).body.items[0].servicePrice,undefined);
    assert.equal((await call("inventory","GET",undefined,"c")).status,404);
    for(const supplies of [[],[material,material],[{...material,unitCost:1}],[{...material,quantityMilli:"0"}]])
      assert.equal((await post({...sale(),supplies})).status,422);
    assert.equal((await post({...sale(),attendanceRecord:false})).status,422);
    assert.equal((await call("inventory/"+material.itemId,"PATCH",{revision:3,servicePrice:null})).status,200);
    assert.deepEqual((await call(catalog,"GET",undefined,"c")).body.items,[]);
    assert.equal((await post(sale())).body.code,"SUPPLY_CONFLICT");
    sql.exec("UPDATE cashier_grants SET revoked_at=2 WHERE id='g'");
    assert.equal((await call(catalog,"GET",undefined,"c")).status,404);
  }finally{sql.close();}
});
test("one unavailable item rolls back the entire receipt including change, stock and journal",async()=>{
  const {sql,call,product,post,sale,material}=await setup();
  try{
    const next=await product("T2");
    for(const bad of [{...next,quantityMilli:"4000"},{...next,itemId:"missing"}]){
      const result=await post({...sale(),supplies:[material,bad],change:{reference:"TEST",deltaMinor:"500"}});
      assert.equal(result.body.code,"SUPPLY_CONFLICT");
      for(const table of ["journal_entries","service_supplies","change_events"])
        assert.equal((sql.prepare("SELECT count(*) n FROM "+table).get() as any).n,0);
      assert.deepEqual((await call("inventory")).body.items.map((i:any)=>i.stockMilli),["3000","3000"]);
    }
    assert.equal((await post({...sale(),supplies:[material,{...next,quantityMilli:"1250"}]})).status,201);
    assert.deepEqual((await call("inventory")).body.items.map((i:any)=>i.stockMilli),["2000","1750"]);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{sql.close();}
});
test("multiple shared costs preserve cents, including zero bases and tiny amounts",()=>{
  for(let n=1;n<=100;n++){
    const parts=distributeCosts([0n,BigInt(n),101n],[{label:"Gel",amount:"1"},{label:"Guantes",amount:"101"}])!;
    assert.deepEqual(parts[0],[]);
    assert.equal(parts.flat().reduce((t:number,c:any)=>t+Number(c.amount),0),102);
  }
});

test("a late receipt uses its project-day price and rejects days before the first price",async()=>{
  const {sql,sale,call,catalog,post,get,today}=await setup();
  try{
    const day=(offset:number)=>new Date(Date.parse(today)-offset*86400000).toISOString().slice(0,10);
    const {body:{id}}=await call("inventory","POST",{name:"Previous stock",sku:"M1",unit:"ud",minimumMilli:"1000"},"a","earlier");
    await call("inventory/"+id+"/movements","POST",{revision:1,kind:"in",quantityMilli:"5000",effectiveDate:day(5),reason:"Start"},"a","opening");
    sql.prepare("INSERT INTO service_prices VALUES ('home','one',?,3,900,?,'a',?)").run(id,day(2),Date.parse(day(2)));
    assert.equal((await call("inventory/"+id,"PATCH",{revision:3,servicePrice:"1250"})).status,200);
    const eligible=async(offset:number)=>(await call(catalog.replace(today,day(offset))+"&search=M1","GET",undefined,"c")).body.items;
    assert.equal((await eligible(1))[0].version,3);
    assert.equal((await eligible(0))[0].version,4);
    assert.deepEqual(await eligible(3),[]);
    const late=(offset:number,version:number)=>post({...sale(),effectiveDate:day(offset),lateReason:"Offline",
      supplies:[{itemId:id,quantityMilli:"1000",version}]},"late-"+offset+"-"+version);
    assert.equal((await late(3,3)).status,409);
    assert.equal((await late(1,4)).status,409);
    assert.equal((await late(1,3)).status,201);
    assert.equal((await get()).services.length,0);
    const cost=sql.prepare("SELECT unit_cost AS cost FROM service_supplies WHERE item_id=?").get(id);
    assert.equal(cost?.cost,900);
    assert.equal((await call("inventory/"+id+"/movements")).body.movements[0].effectiveDate,day(1));
  }finally{sql.close();}
});

test("free visits consume once across retries without cash, fees, or unauthorized cost disclosure",async()=>{
  const {sql,call,get,today,material,product}=await setup();
  try{
    const second=await product("T2");
    const path="cash-activity?mode=visits&accountId=cash&date="+today;
    const base={categoryId:"visit",reason:"control",note:"Included"};
    const save=(supplies:unknown,key="freeTest1",actor="c")=>call(path,"POST",{...base,supplies},actor,key);
    for(const lines of [[],[material,material],[{...material,unit_cost:1}],[{...material,quantityMilli:"0"}]])
      assert.equal((await save(lines)).status,422);
    assert.equal((await save([material],"freeTest1","b")).status,404);
    assert.equal((await call(path,"POST",{...base,categoryId:"other",supplies:[material]},"c","wrongcat")).status,409);
    for(const invalid of [{...second,quantityMilli:"3001"},{...second,version:4},{...second,itemId:"missing"}]){
      assert.equal((await save([material,invalid])).body.code,"SUPPLY_CONFLICT");
      assert.equal(sql.prepare("SELECT count(*) n FROM free_visits").get()!.n,0);
      assert.deepEqual((await call("inventory")).body.items.map((i:any)=>i.stockMilli),["3000","3000"]);
    }
    const sync="sync?from="+today+"&to="+today+"&visits=1";
    const revision=(await call(sync)).body.revision;
    const a=await save([material,second]);
    assert.ok((await call(sync)).body.revision>revision);
    const recent=async(actor:string)=>(await call(sync+"&cash=cash","GET",undefined,actor)).body.receipts;
    assert.deepEqual(await recent("a"),[]);
    const mine=await recent("c");
    assert.equal(mine.length,1);
    assert.equal(mine[0].kind,"free");
    assert.equal(mine[0].amount,"0");
    assert.doesNotMatch(JSON.stringify(mine),/note|Included|cost|materials/i);
    assert.equal(a.status,201);
    assert.deepEqual(await save([second,material]),a);
    assert.equal((await save([material])).status,409);
    assert.equal((await save(undefined)).status,409);
    assert.equal((await save(undefined,"freeTest2")).status,201);
    assert.equal((await save([second],"freeTest2")).status,409);
    assert.deepEqual((await call("inventory")).body.items.map((i:any)=>i.stockMilli),["2000","2000"]);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,0);
    assert.equal((await get()).services.length,0);
    assert.doesNotMatch(JSON.stringify((await call(path,"GET",undefined,"c")).body),/cost|1250|supplies_json/i);
    const visits=(await call(path)).body.visits;
    assert.deepEqual(visits.find((v:any)=>v.id===a.body.id).materials.map((m:any)=>m.cost),["1250","1250"]);
    assert.throws(()=>sql.exec("DELETE FROM free_visit_supplies"),/SUPPLY_HISTORY/);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
    sql.exec("INSERT INTO cash_account_closures VALUES ('home','one','cash','"+today+"','closed','a',1,'USD',0,0,0,0,0,0,0,0,0,0,0,NULL,'')");
    assert.equal((await save([second],"aftercut")).status,409);
    assert.deepEqual(await save([second,material]),a);
    sql.exec("DELETE FROM cashier_accounts WHERE account_id='visit'");
    assert.equal((await save([second,material])).status,409);
    assert.deepEqual(await recent("c"),[]);
  }finally{sql.close();}
});

test("redemption and materials succeed or roll back together, one fee and one original payment",async()=>{
  const {sql,get,post,sale,call,today,material}=await setup();
  try{
    const entryId=(await post(sale())).body.entry.id;
    const path="cash-activity?mode=adjustments&accountId=cash&date="+today;
    const defer=await call(path,"POST",{entryId,operation:"defer",billed:true,reason:"Reschedule",scheduled:today,label:"Control 1"},"c","deferred1");
    assert.equal(defer.status,201,JSON.stringify(defer.body));
    assert.equal((await get()).services.length,0);
    const visit=(quantityMilli:string,key="redeem01")=>call(path.replace("adjustments","visits"),"POST",{
      reason:"prepaid",reference:defer.body.reference,categoryId:"visit",supplies:[{...material,quantityMilli}]
    },"c",key);
    assert.equal((await visit("3000")).body.code,"SUPPLY_CONFLICT");
    assert.equal((await get()).services.length,0);
    const success=await visit("500");
    assert.equal(success.status,201);
    assert.deepEqual(await visit("500"),success);
    assert.equal((await visit("1000")).status,409);
    assert.equal((await visit("500","redeem02")).status,409);
    assert.equal((await call("inventory")).body.items[0].stockMilli,"1500");
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()!.n,1);
    const {services}=await get();
    assert.equal(services.length,1);
    assert.equal(services[0].gross,"3500");
    assert.deepEqual(services[0].costs.map((c:any)=>c.amount),["1250","625"]);
    assert.equal(new Set(services[0].costs.map((c:any)=>c.material)).size,2);
  }finally{sql.close();}
});

test("two devices competing for the last unit cannot oversell across paid and free visits",async()=>{
  const {sql,call,post,today,sale,material}=await setup();
  try{
    const path="cash-activity?mode=visits&accountId=cash&date="+today;
    const picker="inventory?mode=service&snapshot=1&cashId=cash&categoryId=visit&date="+today;
    const snapshot=(await call(picker,"GET",undefined,"c")).body.items[0];
    assert.equal(snapshot.since,today);
    assert.deepEqual(Object.keys(snapshot).sort(),["id","name","since","sku","stockMilli","unit","version"]);
    const line={...material,quantityMilli:"3000"};
    const [paid,free]=await Promise.all([post({...sale(),supplies:[line]},"paidlast"),
      call(path,"POST",{categoryId:"visit",reason:"staff",supplies:[line]},"c","freelast")]);
    assert.deepEqual([paid.status,free.status].sort(),[201,409]);
    assert.equal((paid.status===409?paid:free).body.code,"SUPPLY_CONFLICT");
    assert.equal((await call(picker,"GET",undefined,"c")).body.items[0].stockMilli,"0");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM inventory_movements WHERE kind='out'").get()!.n,1);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()!.n,paid.status===201?1:0);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM free_visits").get()!.n,free.status===201?1:0);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{sql.close();}
});
