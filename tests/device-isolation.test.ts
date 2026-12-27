import assert from "node:assert/strict";
import {test} from "node:test";
import {adapter,fixture} from "./planning-fixture.ts";
import {identityRoute} from "../src/identity/routes.ts";
import {deviceManagement} from "../src/identity/device-management.ts";
import {tokenHash} from "../src/identity/crypto.ts";

const origin="https://app.test";
const deviceId=(i:number)=>i.toString(16).padStart(32,"0");

async function scenario(){
  const {sql}=await fixture();
  const db=adapter(sql);
  sql.exec(`
    INSERT INTO users VALUES ('d','AwayReader','unused',NULL);
    INSERT INTO family_memberships VALUES ('away','d','reader',NULL);
    INSERT INTO cashier_grants VALUES ('g','home','one','b','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('g','home','one','cash'),('g','home','one','expense');
  `);
  const add=sql.prepare(`INSERT INTO trusted_devices
    (token_hash,user_id,created_at,expires_at,public_id,label) VALUES (?,?,?,9000000000000,?,?)`);
  // Two unrelated families with overlapping timestamps and alternating public identifiers.
  for(let i=0;i<222;i++)add.run("private-"+i,i%2?"d":"b",100,deviceId(i),(i%2?"away":"home")+" "+i);
  sql.prepare("UPDATE sessions SET device_hash='private-220' WHERE user_id='b'").run();
  sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at,device_hash) VALUES (?,'b',1,9000000000000,'private-220')")
    .run(await tokenHash("e".repeat(64)));
  sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at,device_hash) VALUES (?,'b',1,9000000000000,'private-218')")
    .run(await tokenHash("f".repeat(64)));
  async function call(actor:string,path:string,method="GET",body?:unknown){
    const req=new Request(origin+"/api/v1/"+path,{method,headers:{origin,"content-type":"application/json",
      cookie:"__Host-finansas_session="+actor.repeat(64)},body:body?JSON.stringify(body):undefined});
    const result=path.startsWith("auth/")?await identityRoute(req,{DB:db},new Headers()):
      await deviceManagement(req,db,new Headers());
    assert.ok(result);
    assert.equal(result.headers.get("set-cookie"),null);
    return {status:result.status,body:await result.json()};
  }
  const page=(actor:string,family:string,after="")=>call(actor,"device-management?familyId="+family+"&after="+encodeURIComponent(after));
  const rename=(actor:string,i:number,label:string)=>call(actor,"auth/devices/"+deviceId(i),"PATCH",{previous:"home "+i,label});
  const block=(actor:string,i:number,family:string)=>call(actor,"device-management/"+deviceId(i)+"?familyId="+family,"DELETE");
  return {sql,db,add,call,page,rename,block};
}

test("supervised device cursors never authorize access to another family, even with repeated grant paths and tied dates",async()=>{
  const {sql,page,block,rename,add}=await scenario();
  try{
    const first=(await page("a","home")).body;
    assert.equal(first.devices.length,50);
    assert.equal(first.devices[0].id,deviceId(220));
    assert.deepEqual(Object.keys(first.devices[0]).sort(),["createdAt","expiresAt","id","label","username"]);
    assert.doesNotMatch(JSON.stringify(first),/private-|away|AwayReader/);
    const after=first.nextCursor;
    assert.deepEqual((await page("c","home",after)).body,{devices:[],nextCursor:null});
    assert.deepEqual((await page("a","away",after)).body,{devices:[],nextCursor:null});
    const unrelated=(await page("c","away",after)).body;
    assert.equal(unrelated.devices.length,50);
    assert.ok(unrelated.devices.every((r:{username:string})=>r.username==="AwayReader"));
    assert.equal((await block("c",120,"away")).status,404);
    assert.equal((await rename("a",120,"Not allowed")).status,404);
    assert.equal((await block("a",122,"home")).status,200);
    add.run("private-new","b",101,deviceId(222),"New phone");
    const second=(await page("a","home",after)).body;
    const third=(await page("a","home",second.nextCursor)).body;
    assert.equal(second.devices.length,50);
    assert.equal(third.devices.length,11);
    assert.equal(third.nextCursor,null);
    const actual=[...first.devices,...second.devices,...third.devices].map(row=>row.id);
    assert.deepEqual(actual,Array.from({length:111},(_,i)=>deviceId(220-2*i)));
    assert.equal((await page("a","home")).body.devices[0].id,deviceId(222));
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='a'");
    assert.deepEqual((await page("a","home",after)).body,{devices:[],nextCursor:null});
    assert.equal((await block("a",120,"home")).status,404);
    assert.equal((await rename("b",120,"Still mine")).status,200);
  }finally{sql.close();}
});

test("a competing rename from an independent live session wins before the old tab commits",async()=>{
  const {sql,db,call,rename}=await scenario();
  try{
    const prepare=db.prepare.bind(db);
    db.prepare=query=>{
      if(query.startsWith("UPDATE trusted_devices SET label=")){
        sql.prepare("UPDATE trusted_devices SET label='Saved elsewhere' WHERE public_id=?").run(deviceId(220));
      }
      return prepare(query);
    };
    assert.equal((await rename("f",220,"Stale update")).status,409);
    assert.equal(sql.prepare("SELECT label FROM trusted_devices WHERE public_id=?").get(deviceId(220))?.label,"Saved elsewhere");
    assert.equal((await call("b","auth/me")).status,200);
    assert.equal((await call("f","auth/me")).status,200);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM trusted_devices WHERE revoked_at IS NOT NULL").get()?.n,0);
  }finally{sql.close();}
});

test("two sessions share the same lost phone: blocking once terminates both, preserves other devices and prevents stale renames",async()=>{
  const {sql,call,block,rename}=await scenario();
  try{
    const results=await Promise.all([block("a",220,"home"),block("a",220,"home")]);
    assert.deepEqual(results.map(r=>r.status).sort(),[200,404]);
    for(const token of ["b","e"]){
      assert.equal((await call(token,"auth/devices")).status,401);
      assert.equal((await rename(token,218,"Blocked session")).status,401);
    }
    assert.equal((await rename("f",220,"Lost phone")).status,404);
    assert.equal((await rename("f",218,"Other device")).status,200);
    const current=(await call("f","auth/devices")).body.devices;
    assert.deepEqual(current.filter((row:{current:boolean})=>row.current).map((row:{id:string})=>row.id),[deviceId(218)]);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM sessions WHERE user_id='b' AND revoked_at IS NOT NULL").get()?.n,2);
    assert.equal((await call("a","auth/me")).status,200);
  }finally{sql.close();}
});

test("supervisor checks the live session during pagination and before blocking, including in-flight revocations",async()=>{
  for(const command of ["list","block"]){
    const {sql,db,page,block}=await scenario();
    try{
      const after=(await page("a","home")).body.nextCursor;
      const prepare=db.prepare.bind(db);
      db.prepare=query=>{
        if(query.startsWith(command==="list"?"SELECT d.public_id":"UPDATE trusted_devices SET revoked_at")){
          sql.exec("UPDATE sessions SET revoked_at=1 WHERE user_id='a'");
        }
        return prepare(query);
      };
      if(command==="list")assert.deepEqual((await page("a","home",after)).body,{devices:[],nextCursor:null});
      else assert.equal((await block("a",120,"home")).status,404);
      assert.equal(sql.prepare("SELECT COUNT(*) n FROM trusted_devices WHERE revoked_at IS NOT NULL").get()?.n,0);
    }finally{sql.close();}
  }
});
