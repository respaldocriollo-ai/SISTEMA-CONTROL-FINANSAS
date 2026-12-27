import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import worker from "../src/worker.ts";
import {encryptTotp,passwordVerifier,randomToken,tokenHash,totpAt} from "../src/identity/crypto.ts";
import {trustExpiresAt} from "../src/identity/device-trust.ts";

async function renewal(expired:boolean){
  const {sql}=await fixture();
  const DB=adapter(sql);
  const env={DB,TOTP_KEY:randomToken()};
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
  const login=async(withCode:boolean)=>request("auth/login","__Host-finansas_device="+device,"POST",{
    username:"partner",password,trust:true,deviceName:"Renewed",
    code:withCode?await totpAt(secret,Math.floor(Date.now()/30000)):undefined});
  return {sql,DB,login,block,expires};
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
  }finally{sql.close();}
});

test("password-only login keeps the active device and its original trust deadline",async()=>{
  const {sql,login,expires}=await renewal(false);
  try{
    const response=await login(false);
    assert.equal(response.status,200);
    assert.doesNotMatch(response.headers.get("set-cookie")??"",/__Host-finansas_device=/);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM trusted_devices").get()?.n,1);
    assert.equal(sql.prepare("SELECT expires_at FROM trusted_devices").get()?.expires_at,expires);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM sessions WHERE user_id='b' AND device_hash IS NOT NULL").get()?.n,2);
  }finally{sql.close();}
});
