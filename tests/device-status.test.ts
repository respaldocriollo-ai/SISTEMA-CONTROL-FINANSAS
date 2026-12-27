import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {identityRoute} from "../src/identity/routes.ts";
import {deviceManagement} from "../src/identity/device-management.ts";

const id=(i:number)=>i.toString(16).padStart(32,"0");
const origin="https://app.test";
async function setup(){
  const {sql}=await fixture();
  const db=adapter(sql),now=Date.now();
  function add(i:number,user:string,expiry=now+86400000,revoked:number|null=null){
    sql.prepare(`INSERT INTO trusted_devices (token_hash,user_id,created_at,expires_at,revoked_at,public_id,label)
      VALUES (?,?,?,?,?,?,?)`).run("private"+i,user,now-40*86400000,expiry,revoked,id(i),"Device "+i);
  }
  async function call(actor:string,path:string,method="GET",body?:unknown){
    const req=new Request(origin+"/api/v1/"+path,{method,body:JSON.stringify(body),
      headers:{origin,cookie:"__Host-finansas_session="+actor.repeat(64),"content-type":"application/json"}});
    const res=path.startsWith("auth/")?await identityRoute(req,{DB:db},new Headers()):
      await deviceManagement(req,db,new Headers());
    assert.ok(res);
    return {status:res.status,body:await res.json()};
  }
  return {sql,now,add,call};
}
const list="device-management?familyId=home";
const active=list+"&view=active",blocked=list+"&view=blocked";

test("owner can verify closure, including a session surviving trust expiry",async()=>{
  const {sql,now,add,call}=await setup();
  try{
    add(1,"b",now-1000);add(2,"b",now-1000);add(3,"b");add(4,"c");
    sql.exec(`UPDATE sessions SET device_hash='private1' WHERE user_id='b';
      INSERT INTO sessions VALUES ('old','b',1,2,NULL,'private3'),('closed','b',1,9000000000000,2,'private3')`);
    const devices=(await call("a",active)).body.devices;
    assert.deepEqual(devices.map((row:{label:string;hasSession:boolean})=>[row.label,row.hasSession]),
      [["Device 3",false],["Device 1",true]]);
    assert.equal(devices[1].trustExpired,true);
    assert.doesNotMatch(JSON.stringify(devices),/private|token|device_hash/i);
    const current=(await call("b","auth/devices")).body.devices.find((row:{current:boolean})=>row.current);
    assert.equal(current.trustExpired,true);
    assert.equal((await call("b","auth/devices/"+id(1),"PATCH",{label:"Rename",previous:"Device 1"})).status,404);
    const block=(i:number)=>call("a","device-management/"+id(i)+"?familyId=home","DELETE");
    assert.equal((await block(2)).status,404);
    assert.equal((await block(1)).status,200);
    assert.equal((await block(1)).status,404);
    assert.equal((await call("b","auth/me")).status,401);
    const past=(await call("a",blocked)).body.devices;
    assert.equal(past.length,1);
    assert.equal(past[0].hasSession,false);
    assert.equal(past[0].expiresAt,now-1000);
    assert.ok(past[0].blockedAt>=now);
    assert.equal((await call("a",active)).body.devices.length,1);
  }finally{sql.close();}
});

test("personal blocking can close a current session after trust expires without granting fresh trust",async()=>{
  const {sql,now,add,call}=await setup();
  try{
    add(1,"b",now-1000);
    sql.exec("UPDATE sessions SET device_hash='private1' WHERE user_id='b'");
    assert.equal((await call("b","auth/devices/"+id(1),"DELETE")).status,200);
    assert.equal((await call("b","auth/me")).status,401);
    assert.equal((await call("a",blocked)).body.devices[0].hasSession,false);
  }finally{sql.close();}
});

test("recent revocations sort by date and ID within live permissions, not creation or cursor ownership",async()=>{
  const {sql,now,add,call}=await setup();
  try{
    for(let i=0;i<54;i++)add(i,"b",now-500,now-1000);
    add(54,"b",now-100,now-2000);
    add(55,"b",now-100,now-31*86400000);
    add(56,"c",now+1000,now);
    const first=(await call("a",blocked)).body;
    assert.equal(first.devices.length,50);
    assert.equal(first.devices[0].id,id(53));
    const next=blocked+"&after="+first.nextCursor;
    assert.deepEqual((await call("a",next)).body.devices.map((r:{id:string})=>r.id),[3,2,1,0,54].map(id));
    assert.deepEqual((await call("c",next)).body,{devices:[],nextCursor:null});
    for(const suffix of ["&view=other","&view=","&view=active&view=blocked","&view=active&familyId=away"]){
      assert.equal((await call("a",list+suffix)).status,400);
    }
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b'");
    assert.deepEqual((await call("a",next)).body,{devices:[],nextCursor:null});
  }finally{sql.close();}
});

test("a recovery delegate can still assist the owner without access to session flags or history",async()=>{
  const {sql,now,add,call}=await setup();
  try{
    sql.exec(`UPDATE family_memberships SET role='administrator' WHERE user_id='b';
      INSERT INTO totp_credentials VALUES('a','unused','1',1,NULL);
      INSERT INTO device_delegation_events VALUES ('home','a','b',1,1,'owner',1,unixepoch()/30);`);
    add(1,"a");add(2,"a",now+10000,now);
    const classic=(await call("b",list)).body.devices;
    assert.equal(classic.length,1);
    assert.ok(!("hasSession" in classic[0]));
    for(const url of [active,blocked])assert.deepEqual((await call("b",url)).body,{devices:[],nextCursor:null});
  }finally{sql.close();}
});
