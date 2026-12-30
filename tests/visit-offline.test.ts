import assert from "node:assert/strict";
import {test} from "node:test";
import {localSupplies,offlinePost,sameScope,serviceSnapshot} from "../public/offline-package.js";
import {journeys} from "../public/help-journeys.js";

const day="2026-12-30";
const model={id:"sku",name:"Espéculo",sku:"M-1",since:day,unit:"ud",stockMilli:"3000",version:4};
const book={familyId:"home",id:"one",role:"cashier",kind:"project",currency:"USD",timeZone:"UTC",
  items:[{kind:"cash",id:"cash"},{kind:"income",id:"visit"}],supplies:[model]};
const body={kind:"income",cashAccountId:"cash",categoryAccountId:"visit",reason:"control",effectiveDate:day,
  payments:[],amountMinor:"0",supplies:[{itemId:model.id,version:4,quantityMilli:"1250"}]};

test("one encrypted register reserves across drawers but never across projects or families",()=>{
  const entry={book:"home:one",body};
  const entries=[entry,{...entry,type:"free",body:{...body,cashAccountId:"other"}},{...entry,receipt:"ok"},
    {...entry,book:"home:two"},{...entry,book:"other:one"}];
  const find=(date=day,search="especulo")=>localSupplies(book,entries,{date,search,itemId:undefined})!.items;
  assert.equal(find()[0].stockMilli,"500");
  assert.equal(find(day,"m-1")[0].stockMilli,"500");
  assert.equal(model.stockMilli,"3000");
  assert.deepEqual(find("2026-12-29"),[]);
  assert.deepEqual(find(day,"unknown"),[]);
  assert.equal(localSupplies(book,[entry,entry,entry],{date:day,itemId:"sku"})!.items[0].stockMilli,"0");
});

test("stock updates and old profiles do not invalidate scope, removed grants still do",()=>{
  const {kind,supplies,...legacy}=book;
  assert.equal(sameScope([book],[legacy]),true);
  assert.equal(sameScope([book],[{...book,supplies:[]}]),true);
  assert.equal(sameScope([book],[{...book,items:book.items.slice(0,1)}]),false);
  assert.equal(sameScope([book],[{...book,role:"owner"}]),false);
  assert.equal(sameScope([book],[]),false);
});

test("a free offline record never posts a zero amount to the journal",()=>{
  const visit=offlinePost(book,{body,type:"free"});
  const url=new URL(visit.path,"https://example.invalid");
  assert.equal(url.pathname,"/api/v1/books/one/cash-activity");
  assert.deepEqual(Object.fromEntries(url.searchParams),{familyId:"home",mode:"visits",accountId:"cash",date:day});
  assert.deepEqual(JSON.parse(JSON.stringify(visit.body)),{supplies:body.supplies,categoryId:"visit",reason:"control"});
  assert.equal(offlinePost(book,{body}).path,"/api/v1/books/one/entries?familyId=home");
});

test("offline catalog follows all pages, allowlists fields, rejects partial copies and respects account scope",async t=>{
  const paths:string[]=[];
  let duplicate=false;
  t.mock.method(globalThis,"fetch",async(path:string,init:RequestInit)=>{
    paths.push(path);
    assert.equal(new Headers(init.headers).get("x-finansas-offline"),"device");
    const more=new URL(path,"https://example.invalid").searchParams.get("offset")==="0";
    return Response.json({items:[{...model,id:more||duplicate?"id1":"id2",unitCost:100,supplier:"x"}],nextOffset:more?1:null});
  });
  const user={binding:"device"};
  assert.equal(await serviceSnapshot(user,{...book,kind:"household"}),undefined);
  assert.equal(await serviceSnapshot(user,{...book,items:[book.items[0]]}),undefined);
  assert.equal(paths.length,0);
  const rows=await serviceSnapshot(user,book,day);
  assert.equal(rows!.length,2);
  assert.doesNotMatch(JSON.stringify(rows),/unitCost|supplier/);
  assert.match(paths[0],/cashId=cash&categoryId=visit/);
  duplicate=true;
  await assert.rejects(serviceSnapshot(user,book,day),/CATALOG/);
});

test("free visit walkthrough is bilingual and visible only to users allowed to receive in a project",()=>{
  const guide=(role:string,kind:string,income:boolean,es=true)=>journeys({role,kind,rights:{income},es},["activity"]).find((g:any)=>g.id==="freeSupplies");
  assert.equal(guide("cashier","project",true)?.steps.length,4);
  assert.match(guide("owner","project",true,false)?.steps[2].text,/Supplies used/);
  assert.equal(guide("reader","project",true),undefined);
  assert.equal(guide("cashier","project",false),undefined);
  assert.equal(guide("owner","household",true),undefined);
});
