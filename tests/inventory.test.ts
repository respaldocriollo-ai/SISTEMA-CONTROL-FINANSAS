import assert from "node:assert/strict";
import { test } from "node:test";
import { inventoryList, inventoryMovements } from "../src/inventory.ts";
import { fixture } from "./planning-fixture.ts";

const item={name:"Café molido",sku:"caf-a_1.0/2",unit:"kg",minimumMilli:"1500"};
const incoming={revision:1,kind:"in",quantityMilli:"2001",effectiveDate:"2024-01-01",reason:"Initial count"};

test("inventory separates books, enforces role and origin, and preserves edits and idempotency",async()=>{
  const {sql,call}=await fixture();
  try {
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await call("inventory","GET",undefined,"c")).status,404);
    assert.equal((await call("inventory","GET",undefined,"x")).status,401);
    assert.equal((await call("inventory","POST",item,"b")).status,404);
    assert.equal((await call("inventory","POST",item,"a","k","one","https://other.test")).status,403);
    assert.equal((await call("inventory","POST",item,"a","")).status,400);
    assert.deepEqual((await call("inventory")).body,{items:[],lowCount:0,activeCount:0,nextOffset:null});
    for (const patch of [{sku:"BAD SKU"},{sku:"%"},{name:" "},{unit:" "},{sku:"a".repeat(49)},
      {minimumMilli:5},{minimumMilli:"0.5"},{minimumMilli:"-1"},{minimumMilli:"1000000000001"}]) {
      assert.equal((await call("inventory","POST",{...item,...patch})).status,400);
    }
    const created=await call("inventory","POST",item);
    assert.equal(created.status,201);
    const path="inventory/"+created.body.id;
    assert.equal((await call("inventory","POST",{...item,sku:item.sku.toUpperCase()},"a","k2")).body.code,"SKU_CONFLICT");
    assert.equal((await call("inventory","POST",item,"a","k2","two")).status,201);
    assert.equal((await call(path+"/movements","POST",incoming,"a","k3","two")).status,409);
    assert.equal((await call(path+"/movements","POST",incoming,"b")).status,404);
    const other=await call("inventory","POST",{...item,sku:"NEW"},"a","k4");
    assert.equal((await call(path,"PATCH",{...item,revision:1,sku:"new"})).body.code,"SKU_CONFLICT");
    assert.equal((await call(path,"PATCH",{...item,revision:1,unit:"g"})).status,200);
    assert.equal((await call(path,"PATCH",{...item,revision:1})).status,409);
    assert.deepEqual(await call("inventory","POST",item),created);
    assert.equal((await call("inventory","POST",{...item,unit:"g"})).body.code,"IDEMPOTENCY_CONFLICT");
    const updated=(await call("inventory?search=caFE","GET",undefined,"b")).body;
    assert.equal(updated.items.length,2);
    assert.equal(updated.items[0].unit,"g");
    assert.equal(updated.items[0].sku,item.sku.toUpperCase());
    assert.equal(updated.lowCount,2);
    assert.equal((await call("inventory/"+other.body.id,"PATCH",{revision:1,archived:true})).status,200);
    assert.equal((await call("inventory?state=archived")).body.items.length,1);
    assert.equal((await call("inventory?state=low")).body.items.length,1);
    assert.equal((await call("inventory?export=1")).body.items.length,2);
    assert.equal((await call("inventory?search=caf-a")).body.items.length,1);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM inventory_history WHERE item_id=?").get(created.body.id)?.n,2);
    assert.throws(()=>sql.exec("DELETE FROM inventory_history"),/IMMUTABLE/);
  } finally {sql.close();}
});

test("retroactive withdrawals cannot overdraw any later balance even temporarily within a day",async()=>{
  const {sql,call}=await fixture();
  try {
    const path="inventory/"+(await call("inventory","POST",item)).body.id;
    const post=(patch:object,key:string)=>call(path+"/movements","POST",{...incoming,...patch},"a",key);
    for (const patch of [{quantityMilli:"0"},{quantityMilli:"0.1"},{quantityMilli:"-1"},{quantityMilli:"1000000000001"},
      {kind:"out",quantityMilli:"-1"},{kind:"adjustment",quantityMilli:"-0"},{reason:" "},
      {effectiveDate:"2023-02-29"},{revision:0}]) assert.equal((await post(patch,"test")).status,400);
    assert.equal((await post({effectiveDate:"9999-12-31"},"future")).body.code,"INVENTORY_FUTURE");
    const receipt=await post({},"initial");
    assert.equal(receipt.status,201);
    assert.equal((await post({kind:"out",revision:2,quantityMilli:"2000",effectiveDate:"2024-01-03"},"out")).status,201);
    assert.equal((await post({revision:3,effectiveDate:"2024-01-03"},"back")).status,201);
    const late={revision:4,kind:"adjustment",quantityMilli:"-2",effectiveDate:"2024-01-02"};
    assert.equal((await post(late,"late")).body.code,"INVENTORY_NEGATIVE");
    assert.equal((await post({...late,quantityMilli:"-1"},"late")).status,201);
    assert.deepEqual(await post({},"initial"),receipt);
    assert.equal((await post({quantityMilli:"2500"},"initial")).body.code,"IDEMPOTENCY_CONFLICT");
    assert.equal((await call(path,"PATCH",{revision:5,archived:true})).body.code,"INVENTORY_NOT_EMPTY");
    assert.equal((await call(path,"PATCH",{...item,revision:5,unit:"bag"})).body.code,"INVENTORY_UNIT_LOCKED");
    assert.equal((await call(path,"PATCH",{...item,revision:5,name:"Café A"})).status,200);
    assert.equal((await post({revision:6,kind:"out",quantityMilli:"501",effectiveDate:"2024-01-04"},"low")).status,201);
    const low=(await call("inventory?state=low")).body;
    assert.equal(low.lowCount,1);
    assert.equal(low.items[0].stockMilli,"1500");
    assert.equal(low.items[0].unitLocked,true);
    const history=(await call(path+"/movements")).body.movements;
    assert.deepEqual(history.map((row:{kind:string})=>row.kind),["out","in","out","adjustment","in"]);
    assert.equal(history[3].quantityMilli,"-1");
    assert.equal(history[0].actor,"Owner");
    assert.ok(history[0].recordedAt>Date.parse(history[0].effectiveDate));
    assert.throws(()=>sql.exec("UPDATE inventory_movements SET reason='X'"),/IMMUTABLE/);
    assert.throws(()=>sql.exec("UPDATE inventory_items SET stock_milli=0,revision=revision+1"),/INVENTORY_CONFLICT/);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM journal_entries").get()?.n,0);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  } finally {sql.close();}
});

test("simultaneous debits, archive at zero, restoration and upper bound are atomic",async()=>{
  const {sql,call}=await fixture();
  try {
    const path="inventory/"+(await call("inventory","POST",item)).body.id;
    const post=(patch:object,key:string)=>call(path+"/movements","POST",{...incoming,...patch},"a",key);
    assert.equal((await post({quantityMilli:"1000000000000"},"start")).status,201);
    assert.equal((await post({revision:2},"tooMuch")).body.code,"INVENTORY_OVERFLOW");
    const withdrawal={revision:2,kind:"out",quantityMilli:"1000000000000",effectiveDate:"2024-01-03"};
    const race=await Promise.all([post(withdrawal,"a"),post(withdrawal,"b")]);
    assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
    assert.equal((await post({revision:3,effectiveDate:"2024-01-02"},"back")).body.code,"INVENTORY_OVERFLOW");
    assert.equal((await post({revision:3,kind:"out",quantityMilli:"1",effectiveDate:"2024-01-04"},"negative")).body.code,"INVENTORY_NEGATIVE");
    assert.equal((await call(path,"PATCH",{revision:3,archived:true})).status,200);
    assert.equal((await post({revision:4},"blocked")).status,409);
    assert.equal((await call(path,"PATCH",{revision:4,archived:false})).status,200);
    assert.equal((await post({revision:5,effectiveDate:"2024-01-04"},"open")).status,201);
    assert.equal((await call("inventory")).body.items[0].stockMilli,"2001");
    assert.equal((await call(path+"/movements")).body.movements.length,3);
  } finally {sql.close();}
});

test("large stock history uses date index, pages deterministically, and exports only complete snapshots",async t=>{
  const {sql,call}=await fixture();
  try {
    assert.deepEqual((await call("inventory?export=1")).body,(await call("inventory")).body);
    for(const filter of ["offset=-1","state=unlisted","export=0"]) {
      assert.equal((await call("inventory?"+filter)).status,400);
    }
    sql.exec(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<1000)
      INSERT INTO inventory_items(family_id,book_id,id,name,sku,unit,search_key,minimum_milli,actor_id,updated_at,creator_id,idempotency_key)
        SELECT 'home','one','i'||i,'Item '||i,printf('P%05d',i),'kg','item '||i,10,'a',1,'a','item'||i FROM n;
      WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<5000)
      INSERT INTO inventory_movements SELECT 'home','one','i1','m'||i,i+1,'in',1,
        '2024-01-03','Delivery','a',i,'event'||i FROM n ORDER BY i;`);
    const path="inventory/i1/movements";
    const start=performance.now();
    const late=await call(path,"POST",{...incoming,quantityMilli:"1",revision:5001});
    assert.equal(late.status,201);
    t.diagnostic("Backdated insert across 5,000 later movements in local SQLite: "+(performance.now()-start).toFixed(1)+" ms");
    const first=(await call(path)).body;
    const second=(await call(path+"?offset="+first.nextOffset)).body;
    assert.equal(first.movements[0].id,"m5000");
    assert.equal(first.nextOffset,50);
    assert.equal(second.movements[0].id,"m4950");
    assert.equal(new Set([...first.movements,...second.movements].map(v=>v.id)).size,100);
    const list=(await call("inventory")).body;
    assert.equal(list.nextOffset,50);
    assert.equal(list.items[0].stockMilli,"5001");
    assert.equal(list.lowCount,999);
    const exported=(await call("inventory?export=1")).body;
    assert.equal(exported.items.length,1000);
    assert.deepEqual(exported.items.slice(0,50),list.items);
    assert.equal(exported.nextOffset,null);
    const historyPlan=sql.prepare("EXPLAIN QUERY PLAN "+inventoryMovements).all("home","one","i1",0);
    assert.match(JSON.stringify(historyPlan),/inventory_movements_by_date/);
    const itemPlan=sql.prepare("EXPLAIN QUERY PLAN "+inventoryList).all("home","one","home","one","active","",51,0);
    assert.match(JSON.stringify(itemPlan),/SEARCH inventory_items USING INDEX/);
    assert.equal((await call("inventory","POST",item)).status,201);
    const blocked=await call("inventory?export=1");
    assert.equal(blocked.status,422);
    assert.equal(blocked.body.code,"INVENTORY_EXPORT_LIMIT");
    assert.equal(blocked.body.items,undefined);
  } finally {sql.close();}
});
