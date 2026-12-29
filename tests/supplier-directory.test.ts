import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture} from "./planning-fixture.ts";

test("name-only supplier links to a second space with shared private profiles and independent journal names",async()=>{
  const {call,sql}=await fixture();
  try{
    const {body:{id}}=await call("suppliers","POST",{name:"Agua"});
    const path="supplier-directory/"+id;
    const profile={action:"profile",revision:0,profile:{taxId:"123",bank:"Cuenta 123",phone:"555"}};
    const other=(route:string,body?:object)=>call(route,body?"POST":"GET",body,"a","k","two");
    assert.deepEqual((await call(path)).body.profile,{});
    assert.equal((await call(path,"POST",profile)).status,201);
    assert.equal((await call(path,"POST",profile)).status,409);
    assert.equal((await call(path,"GET",undefined,"b")).status,404);
    assert.equal((await call(path,"POST",profile,"c")).status,404);
    assert.equal((await call(path,"POST",profile,"a","k","one","https://external.test")).status,403);
    assert.equal(JSON.stringify((await call("suppliers")).body).includes("Cuenta 123"),false);
    assert.equal((await other(path)).status,404);
    assert.equal((await other("supplier-directory")).body.available[0].name,"Agua");
    assert.equal((await other(path,{action:"link",origin:"one"})).status,201);
    assert.equal((await other(path,{action:"link",origin:"one"})).status,409);
    assert.equal((await other(path)).body.profile.phone,"555");
    assert.equal((await other(path,{...profile,revision:1,profile:{}})).status,201);
    assert.deepEqual((await call(path)).body.profile,{});
    assert.equal((await call(path)).body.history.length,2);
    assert.equal((await other("supplier-directory")).body.available.length,0);
    assert.equal((await call("suppliers/"+id,"PATCH",{archived:true,revision:1})).status,200);
    assert.equal((await other("suppliers")).body.suppliers[0].archivedAt,null);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
  }finally{sql.close();}
});

test("compare multiple quotes, enforce units and restrict account and stock IDs to the destination",async()=>{
  const {call,sql}=await fixture();
  try{
    const create=async(name:string)=>"supplier-directory/"+(await call("suppliers","POST",{name})).body.id;
    const a=await create("Distribuidor A"),b=await create("Distribuidor B");
    const itemId=(await call("inventory","POST",{name:"Gasas",unit:"caja",sku:"g",minimumMilli:"0"})).body.id;
    const q={action:"quote",product:"Gasas",unit:"caja",price:800,shipping:200,currency:"USD",revision:0,itemId,categoryId:"expense"};
    const offers=async(book="one")=>(await call("supplier-directory/offers?q=gas","GET",undefined,"a","k",book)).body.offers;
    assert.equal((await call(a,"POST",{...q,unit:"kg"})).status,409);
    assert.equal((await call(a,"POST",{...q,categoryId:"cash"})).status,409);
    assert.equal((await call(a,"POST",q)).status,201);
    assert.equal((await call(b,"POST",{...q,price:900,shipping:0})).status,201);
    assert.equal((await call(a,"POST",q)).status,409);
    assert.equal((await offers())[0].seller,"Distribuidor B");
    assert.equal((await call(a,"POST",{...q,price:500,revision:1})).status,201);
    assert.equal((await offers())[0].seller,"Distribuidor A");
    assert.equal((await offers())[0].itemId,itemId);
    assert.equal((await offers("two")).length,0);
    assert.equal((await call(a,"POST",{action:"link",origin:"one"},"a","k","two")).status,201);
    assert.equal((await offers("two"))[0].itemId,null);
    assert.equal((await offers("two"))[0].categoryId,null);
    assert.equal((await call(a,"POST",{...q,inactive:true,revision:2})).status,201);
    assert.equal((await offers()).length,1);
    assert.equal((await call(a)).body.quotes.length,3);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM inventory_movements").get()?.n,0);
  }finally{sql.close();}
});

test("same supplier IDs in unrelated families, accounts and currencies cannot leak quotes or bank details",async()=>{
  const {call,sql}=await fixture();
  try{
    const {body:{id}}=await call("suppliers","POST",{name:"Papelería"});
    const path="supplier-directory/"+id;
    const profile={action:"profile",revision:0,profile:{bank:"Local only"}};
    const quote={action:"quote",product:"Papel",unit:"resma",currency:"USD",price:1000,shipping:0,revision:0};
    sql.prepare("INSERT INTO suppliers(family_id,book_id,id,name,name_key,updated_at,actor_id) VALUES ('away','one',?,'Outside','outside',1,'c')").run(id);
    sql.prepare("INSERT INTO supplier_profiles VALUES('away','one',?,1,?,'c',1)").run(id,JSON.stringify({bank:"Protected"}));
    sql.prepare("INSERT INTO supplier_quotes VALUES ('away','one',?,'outside','Outside','caja',1,0,'USD',NULL,NULL,1,'c',1,0)").run(id);
    sql.exec("INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES('home','three','project','Store','PEN','UTC')");
    assert.equal((await call(path,"POST",profile)).status,201);
    assert.equal((await call(path,"POST",quote)).status,201);
    assert.deepEqual((await call(path)).body.profile,profile.profile);
    assert.deepEqual((await call("supplier-directory/offers")).body.offers.map((x:{product:string})=>x.product),["Papel"]);
    assert.equal((await call(path,"POST",{action:"link",origin:"one"},"a","k","three")).status,201);
    assert.equal((await call("supplier-directory/offers","GET",undefined,"a","k","three")).body.offers.length,0);
    assert.equal((await call(path,"POST",quote,"a","k","three")).status,400);
    assert.equal((await call(path,"POST",{...profile,profile:{bank:"x".repeat(281)}})).status,400);
    assert.equal((await call(path,"POST",{...profile,profile:{password:"secret"}})).status,400);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.deepEqual((await call(path,"GET",undefined,"b")).body.profile,profile.profile);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.equal((await call(path,"GET",undefined,"b")).status,404);
    assert.throws(()=>sql.exec("UPDATE supplier_profiles SET profile='{}'"),/IMMUTABLE_PROFILE/);
    assert.throws(()=>sql.exec("DELETE FROM supplier_quotes"),/IMMUTABLE_QUOTE/);
  }finally{sql.close();}
});
