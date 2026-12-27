import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {identityRoute} from "../src/identity/routes.ts";
import {deviceManagement} from "../src/identity/device-management.ts";
import {deviceLabel} from "../src/identity/device-list.ts";
import {trustExpiresAt} from "../src/identity/device-trust.ts";

const origin="https://app.test";
const id=(n:number)=>n.toString(16).padStart(32,"0");
async function setup(){
  const {sql}=await fixture();
  const db=adapter(sql);
  const now=Date.now();
  const expiresAt=trustExpiresAt(new Date(now)).getTime();
  for(let i=0;i<55;i++){
    sql.prepare(`INSERT INTO trusted_devices(token_hash,user_id,created_at,expires_at,public_id,label)
      VALUES(?,?,?,?,?,?)`).run("hidden-token-"+i,"b",now,expiresAt,id(i),"Phone "+i);
  }
  sql.exec(`UPDATE sessions SET device_hash='hidden-token-54' WHERE user_id='b';
    INSERT INTO trusted_devices(token_hash,user_id,created_at,expires_at,public_id,label,revoked_at)
      VALUES ('expired','b',1,10,'${id(55)}','Expired',NULL),
      ('blocked','b',1,${expiresAt},'${id(56)}','Blocked',1),
      ('hidden-family','c',1,${expiresAt},'${id(57)}','Foreign',NULL);`);
  async function call(user:string,path:string,method="GET",body?:unknown,site=origin){
    const req=new Request(origin+"/api/v1/"+path,{method,body:JSON.stringify(body),
      headers:{origin:site,cookie:"__Host-finansas_session="+user.repeat(64),"content-type":"application/json"}});
    const res=path.startsWith("auth/")?await identityRoute(req,{DB:db},new Headers()):
      await deviceManagement(req,db,new Headers());
    assert.ok(res);
    return {status:res.status,data:await res.json(),cookie:res.headers.get("set-cookie")};
  }
  const rename=(i:number,label:string,previous="Phone "+i)=>call("b","auth/devices/"+id(i),"PATCH",{label,previous});
  return {sql,db,call,rename,expiresAt};
}

test("rename preserves six-month deadline, session and private token, concurrent editors have one winner",async()=>{
  const {sql,rename,call,expiresAt}=await setup();
  try{
    const previous=sql.prepare("SELECT * FROM sessions WHERE user_id='b'").get();
    const edits=await Promise.all([rename(54,"Sala"),rename(54,"Despacho")]);
    assert.deepEqual(edits.map(r=>r.status).sort(),[200,409]);
    const result=edits.find(r=>r.status===200)!;
    assert.equal(result.cookie,null);
    assert.equal(result.data.expiresAt,expiresAt);
    assert.deepEqual(sql.prepare("SELECT * FROM sessions WHERE user_id='b'").get(),previous);
    const list=(await call("b","auth/devices")).data;
    assert.equal(list.devices[0].current,true);
    assert.equal(list.devices.filter((d:{current:boolean})=>d.current).length,1);
    assert.equal(list.devices[0].label,result.data.label);
    assert.equal(list.devices[0].expiresAt,expiresAt);
    assert.doesNotMatch(JSON.stringify(list),/hidden-token|Foreign|Expired|Blocked/);
    assert.equal((await call("b","auth/devices/"+id(54),"DELETE")).status,200);
    assert.equal((await call("b","auth/me")).status,401);
    assert.equal((await call("a","auth/me")).status,200);
  }finally{sql.close();}
});

test("only the signed-in owner can rename an active device with an exact label and valid origin",async()=>{
  const {sql,call,rename}=await setup();
  try{
    const data={previous:"Phone 54",label:"Travel"};
    const path="auth/devices/"+id(54);
    assert.equal((await call("x",path,"PATCH",data)).status,401);
    for(const actor of ["a","c"])assert.equal((await call(actor,path,"PATCH",data)).status,404);
    assert.equal((await call("a","device-management/"+id(54)+"?familyId=home","PATCH",data)).status,405);
    assert.equal((await call("b",path,"PATCH",data,"https://foreign.test")).status,403);
    assert.equal((await call("b",path,"PATCH",{...data,expiresAt:42})).status,400);
    for(const invalid of ["","  ","a".repeat(81),"foo\u202Ebar","\u200B","foo\nbar","\u0000"]){
      assert.equal(deviceLabel(invalid),"");
      assert.equal((await rename(54,invalid)).status,400);
    }
    for(const i of [55,56,57])assert.equal((await rename(i,"Updated")).status,404);
    sql.exec("UPDATE trusted_devices SET label=char(8238)||'Bad' WHERE token_hash='hidden-token-54'");
    assert.equal((await call("b","auth/devices")).data.devices[0].label,"");
    assert.equal((await rename(54,"  Táblet  ","")).data.label,"Táblet");
  }finally{sql.close();}
});

test("lists are keyset paginated, scoped and stable when a page boundary is revoked",async()=>{
  const {sql,call}=await setup();
  try{
    for(const [actor,path,separator] of [["b","auth/devices","?"],["a","device-management?familyId=home","&"]]){
      const first=(await call(actor,path)).data;
      assert.equal(first.devices.length,50);
      assert.ok(first.nextCursor);
      assert.equal(first.devices[0].username,actor==="a"?"Reader":undefined);
      if(actor==="a")assert.equal("current" in first.devices[0],false);
      const last=first.devices.at(-1);
      sql.prepare("UPDATE trusted_devices SET revoked_at=100 WHERE public_id=?").run(last.id);
      const second=(await call(actor,path+separator+"after="+first.nextCursor)).data;
      assert.equal(second.nextCursor,null);
      assert.equal(second.devices.length,actor==="b"?5:4);
      assert.equal(second.devices.at(-1).id,id(0));
      assert.equal((await call(actor,path+separator+"after=not-a-cursor")).status,400);
      assert.doesNotMatch(JSON.stringify([first,second]),/hidden-token|Foreign|Expired|Blocked/);
    }
    assert.equal((await call("c","device-management?familyId=home")).data.devices.length,0);
  }finally{sql.close();}
});

test("the last write rejects a session revoked between lookup and PATCH",async()=>{
  const {sql,db,rename}=await setup();
  try{
    const prepare=db.prepare.bind(db);
    db.prepare=(query:string)=>{
      if(query.startsWith("UPDATE trusted_devices SET label=")){
        sql.exec("UPDATE sessions SET revoked_at=1 WHERE user_id='b'");
      }
      return prepare(query);
    };
    assert.equal((await rename(54,"New")).status,409);
    assert.equal(sql.prepare("SELECT label FROM trusted_devices WHERE public_id=?").get(id(54))?.label,"Phone 54");
  }finally{sql.close();}
});
