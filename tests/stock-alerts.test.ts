import assert from "node:assert/strict";
import {test} from "node:test";
import {fixture} from "./planning-fixture.ts";
import {estimatedEnd,lowStockSql} from "../src/stock-alerts.ts";

const day=(offset:number)=>new Date(Date.now()+offset*86400000).toISOString().slice(0,10);
test("30 copper devices and 15 boxes each alert at 3 in the correct project only, and restocking clears them",async()=>{
  const {sql,call}=await fixture();
  try{
    sql.exec("INSERT INTO cashier_grants VALUES ('grant','home','one','c','a',1,NULL)");
    const sync=async()=>(await call("sync?from="+day(0)+"&to="+day(0))).body.revision;
    const before=await sync();
    const alerts=async(book="one")=>(await call("notifications","GET",undefined,"a","key",book)).body.stockAlert;
    const add=async(sku:string,name:string,unit:string)=>{
      const {body:{id}}=await call("inventory","POST",{sku,name,unit,minimumMilli:"3000"},"a",sku);
      let revision=1;
      const move=async(kind:string,quantity:number,offset:number)=>{
        const result=await call("inventory/"+id+"/movements","POST",{
          kind,quantityMilli:String(quantity*1000),revision:revision++,effectiveDate:day(offset),reason:"Test"
        },"a",crypto.randomUUID());
        assert.equal(result.status,201);
      };
      return {id,move};
    };
    const t=await add("TC","T de cobre","ud"),g=await add("GU","Guantes","cajas");
    await t.move("in",30,-9);
    await g.move("in",15,-45);
    assert.notEqual(await sync(),before);
    await t.move("out",26,-6);
    await g.move("out",10,-20);
    assert.equal((await alerts()).items.length,0);
    await t.move("out",1,0);
    await g.move("out",2,-2);
    assert.deepEqual((await alerts()).items.map((i:{sku:string;stockMilli:string})=>[i.sku,i.stockMilli]),[["GU","3000"],["TC","3000"]]);
    assert.deepEqual((await alerts("two")).items,[]);
    const list=(await call("inventory?state=low")).body;
    assert.equal(list.forecasts[t.id],day(2));
    assert.equal(list.forecasts[g.id],day(8));
    assert.equal(list.lowCount,2);
    assert.equal((await call("inventory?state=low","GET",undefined,"b")).body.forecasts,undefined);
    assert.equal((await call("notifications","GET",undefined,"c")).status,404);
    assert.equal((await call("notifications","GET",undefined,"b")).status,404);
    await g.move("in",6,0);
    await t.move("out",3,0);
    assert.equal((await alerts()).items.length,1);
    assert.equal((await alerts()).items[0].stockMilli,"0");
    assert.equal((await call("inventory/"+t.id,"PATCH",{revision:5,archived:true})).status,200);
    assert.deepEqual((await alerts()).items,[]);
    assert.match(JSON.stringify(sql.prepare("EXPLAIN QUERY PLAN "+lowStockSql).all("home","one")),/inventory_restock/);
  }finally{sql.close();}
});
test("estimated end uses calendar days and refuses misleading projections",()=>{
  const project=(stock:string,start="2024-02-01",days=3)=>estimatedEnd("2024-02-28",start,days,"28000",stock);
  assert.equal(project("1000"),"2024-02-29");
  assert.equal(project("1001"),"2024-03-01");
  assert.equal(project("1000","2024-02-23"),null);
  assert.equal(project("1000","2024-02-01",1),null);
  assert.equal(project("0"),null);
  assert.equal(project("1000000000000"),null);
});
