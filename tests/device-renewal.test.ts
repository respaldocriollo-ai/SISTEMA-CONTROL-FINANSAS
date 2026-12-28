import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import worker from "../src/worker.ts";
import {encryptTotp,passwordVerifier,randomToken,tokenHash,totpAt} from "../src/identity/crypto.ts";
import {trustExpiresAt} from "../src/identity/device-trust.ts";

async function renewal(expired:boolean,admin=false){
  const {sql}=await fixture();
  const DB=adapter(sql);
  const env={DB,TOTP_KEY:randomToken(),PLATFORM_ADMIN_ID:admin?"b":"a"};
  const origin="https://app.test";
  const password=randomToken(),device=randomToken(),id=crypto.randomUUID();
  const secret=crypto.getRandomValues(new Uint8Array(20));
  const expires=Date.now()+(expired?-1:60000);
  const hash=await tokenHash(device);
  sql.prepare("UPDATE users SET username='partner',password_verifier=? WHERE id='b'").run(await passwordVerifier(password));
  sql.prepare("INSERT INTO totp_credentials VALUES ('b',?,'1',1,NULL)").run(await encryptTotp(secret,env.TOTP_KEY,"b"));
  sql.prepare(`INSERT INTO trusted_devices(token_hash,user_id,created_at,expires_at,public_id,label)
    VALUES (?,'b',1,?,?,'Original')`).run(hash,expires,id);
  sql.prepare("UPDATE sessions SET device_hash=? WHERE user_id='b'").run(hash);
  const request=(path:string,cookie:string,method:string,body?:object)=>worker.fetch(new Request(origin+"/api/v1/"+path,
    {method,headers:{origin,cookie,"content-type":"application/json"},body:JSON.stringify(body)}),env);
  const block=()=>request("device-management/"+id+"?familyId=home","__Host-finansas_session="+"a".repeat(64),"DELETE");
  const login=async(withCode:boolean,trust=true)=>request("auth/login","__Host-finansas_device="+device,"POST",{
    username:"partner",password,trust,deviceName:"Renewed",
    code:withCode?await totpAt(secret,Math.floor(Date.now()/30000)):undefined});
  return {sql,DB,login,block,expires,request,device};
}

test("blocking an expired but signed-in phone during renewal prevents a new trust record and session",async()=>{
  const {sql,DB,login,block}=await renewal(true);
  try{
    let blocked=0;
    const batch=DB.batch.bind(DB);
    DB.batch=async statements=>{
      blocked=(await block()).status;
      return batch(statements);
    };
    const response=await login(true);
    assert.equal(blocked,200);
    assert.equal(response.status,401);
    assert.equal(response.headers.get("set-cookie"),null);
    assert.equal(sql.prepare("SELECT count(*) n FROM sessions WHERE user_id='b' AND revoked_at IS NULL").get()?.n,0);
    assert.equal(sql.prepare("SELECT count(*) n FROM trusted_devices WHERE user_id='b' AND revoked_at IS NULL").get()?.n,0);
    assert.equal((await login(true)).status,403);
  }finally{sql.close();}
});

test("session creation rechecks six-month expiry at commit, after password verification",async()=>{
  const {sql,DB,login,expires}=await renewal(false);
  try{
    const batch=DB.batch.bind(DB);
    let seconds=Date.now()/1000;
    sql.function("unixepoch",(_unit)=>seconds);
    DB.batch=async statements=>{
      seconds=Math.ceil(expires/1000);
      return batch(statements);
    };
    const response=await login(false);
    assert.equal(response.status,401);
    assert.equal(response.headers.get("set-cookie"),null);
    assert.equal(sql.prepare("SELECT count(*) n FROM sessions WHERE user_id='b'").get()?.n,1);
  }finally{sql.close();}
});

test("expired trust can still renew with a fresh authenticator and lasts six calendar months",async()=>{
  const {sql,login}=await renewal(true);
  try{
    assert.equal((await login(false)).status,401);
    const result=await login(true);
    assert.equal(result.status,200);
    const row=sql.prepare("SELECT created_at,expires_at FROM trusted_devices WHERE label='Renewed'").get();
    assert.ok(row);
    assert.equal(row.expires_at,trustExpiresAt(new Date(Number(row.created_at))).getTime());
    const session=sql.prepare("SELECT s.expires_at FROM sessions s JOIN trusted_devices d ON s.device_hash=d.token_hash WHERE d.label='Renewed'").get();
    assert.equal(session?.expires_at,row.expires_at);
    const age=Number(result.headers.get("set-cookie")?.match(/__Host-finansas_session=[a-f0-9]+; Max-Age=(\d+)/)?.[1]);
    assert.ok(Math.abs(age-(Number(row.expires_at)-Date.now())/1000)<3);
  }finally{sql.close();}
});

test("password-only login keeps the active device and its original trust deadline",async()=>{
  const {sql,login,expires}=await renewal(false);
  try{
    const response=await login(false);
    assert.equal(response.status,200);
    assert.doesNotMatch(response.headers.get("set-cookie")??"",/__Host-finansas_device=/);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM trusted_devices").get()?.n,1);
    assert.equal(sql.prepare("SELECT expires_at FROM sessions WHERE user_id='b' ORDER BY rowid DESC LIMIT 1").get()?.expires_at,expires);
    assert.equal(sql.prepare("SELECT expires_at FROM trusted_devices").get()?.expires_at,expires);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM sessions WHERE user_id='b' AND device_hash IS NOT NULL").get()?.n,2);
  }finally{sql.close();}
});

test("untrusted and platform sessions retain the twelve-hour limit",async()=>{
  for(const admin of [false,true]){
    const {sql,login}=await renewal(true,admin);
    try{
      const result=await login(true,admin);
      assert.equal(result.status,200);
      const row=sql.prepare("SELECT expires_at-created_at AS duration,device_hash FROM sessions WHERE user_id='b' ORDER BY rowid DESC LIMIT 1").get();
      assert.equal(row?.duration,43200000);
      assert.equal(Boolean(row?.device_hash),admin);
    }finally{sql.close();}
  }
});

test("legacy session upgrades once with matching device only, never after logout",async()=>{
  const {sql,device,request}=await renewal(false);
  try{
    const now=Date.now(),deadline=trustExpiresAt(new Date(now)).getTime();
    sql.prepare("UPDATE trusted_devices SET expires_at=? WHERE user_id='b'").run(deadline);
    sql.prepare("UPDATE sessions SET created_at=?,expires_at=? WHERE user_id='b'").run(now,now+43200000);
    const session="__Host-finansas_session="+"b".repeat(64);
    const both=session+"; __Host-finansas_device="+device;
    const me=(cookie:string)=>request("auth/me",cookie,"GET");
    const end=()=>sql.prepare("SELECT expires_at FROM sessions WHERE user_id='b'").get()?.expires_at;
    for(const cookie of [session,session+"; __Host-finansas_device="+randomToken()]){
      assert.equal((await me(cookie)).headers.get("set-cookie"),null);
      assert.equal(end(),now+43200000);
    }
    assert.match((await me(both)).headers.get("set-cookie")??"",/Secure; HttpOnly; SameSite=Strict/);
    assert.equal(end(),deadline);
    assert.equal((await me(both)).headers.get("set-cookie"),null);
    assert.equal((await request("auth/logout",both,"POST",{})).status,200);
    assert.equal((await me(both)).status,401);
    assert.equal((await me("__Host-finansas_device="+device)).status,401);
  }finally{sql.close();}
});

test("a supervisor can immediately end a long-lived cashier session",async()=>{
  const {sql,device,request,login,block}=await renewal(false);
  try{
    sql.exec("DELETE FROM family_memberships WHERE user_id='b'; INSERT INTO cashier_grants VALUES ('g','home','one','b','a',1,NULL)");
    const end=trustExpiresAt(new Date()).getTime();
    sql.prepare("UPDATE trusted_devices SET expires_at=? WHERE user_id='b'").run(end);
    const result=await login(false);
    assert.equal(result.status,200);
    const cookie=result.headers.get("set-cookie")!.split(";")[0]+"; __Host-finansas_device="+device;
    assert.equal(sql.prepare("SELECT expires_at FROM sessions WHERE user_id='b' ORDER BY rowid DESC LIMIT 1").get()?.expires_at,end);
    assert.equal((await request("auth/me",cookie,"GET")).status,200);
    assert.equal((await block()).status,200);
    assert.equal((await request("auth/me",cookie,"GET")).status,401);
    assert.equal((await login(false)).status,403);
  }finally{sql.close();}
});
