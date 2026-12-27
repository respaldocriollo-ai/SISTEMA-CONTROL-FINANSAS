import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {deviceDelegationRoute} from "../src/identity/device-delegation.ts";
import {deviceManagement} from "../src/identity/device-management.ts";
import {identityRoute} from "../src/identity/routes.ts";
import {decryptTotp,encryptTotp,passwordVerifier,randomToken,tokenHash,totpAt} from "../src/identity/crypto.ts";

const origin="https://app.test";
const current=()=>Math.floor(Date.now()/30000);
async function setup(){
  const {sql}=await fixture();
  const env={DB:adapter(sql),TOTP_KEY:randomToken()};
  const secret=crypto.getRandomValues(new Uint8Array(20));
  sql.exec(`
    UPDATE users SET username=lower(username);
    UPDATE family_memberships SET role='administrator' WHERE user_id='b';
    INSERT INTO users VALUES ('d','second','none',NULL),('e','employee','none',NULL),('f','viewer','none',NULL);
    INSERT INTO family_memberships VALUES ('home','d','owner',NULL),('home','f','reader',NULL),('away','b','administrator',NULL);
    INSERT INTO cashier_grants VALUES ('grant','home','one','e','a',1,NULL);
    INSERT INTO trusted_devices (token_hash,user_id,created_at,expires_at,public_id,label)
      VALUES ('first','a',1,9999999999999,'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','Phone'),
        ('second','d',1,9999999999999,'dddddddddddddddddddddddddddddddd','Tablet');
    INSERT INTO recovery_codes (code_hash,user_id) VALUES ('personal','a');
  `);
  for(const user of ["d","e","f"]) sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES(?,?,1,?)")
    .run(await tokenHash(user.repeat(64)),user,Date.now()+60000);
  sql.prepare("INSERT INTO totp_credentials VALUES ('a',?,'1',1,NULL)").run(await encryptTotp(secret,env.TOTP_KEY,"a"));
  async function call(path:string,actor="a",method="GET",body?:unknown,family="home",source=origin){
    const req=new Request(origin+"/api/v1/"+path+"?familyId="+family,{method,headers:{origin:source,
      cookie:"__Host-finansas_session="+actor.repeat(64),"content-type":"application/json"},body:JSON.stringify(body)});
    const response=path.startsWith("device-management")?await deviceManagement(req,env.DB,new Headers()):
      path.startsWith("auth/")?await identityRoute(req,env,new Headers()):await deviceDelegationRoute(req,env,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json()};
  }
  const grant=async(revision=0,step=current())=>call("device-delegations","a","PUT",{
    username:"reader",enabled:revision%2===0,revision,code:await totpAt(secret,step)});
  const issue=(username="owner",family="home")=>call("device-management","b","POST",{username},family);
  const available=()=>sql.prepare("SELECT COUNT(*) n FROM available_recovery_codes WHERE issued_by='b'").get()?.n;
  return {sql,env,secret,call,grant,issue,available};
}

test("owner consent authorizes only their own devices without promoting the administrator or exposing other families",async()=>{
  const {sql,call,grant,issue}=await setup();
  try{
    assert.deepEqual((await call("device-delegations")).body,{role:"owner",members:[{username:"reader",enabled:false,revision:0}]});
    assert.deepEqual((await call("device-delegations","b")).body.members,[]);
    assert.equal((await issue()).status,422);
    assert.equal((await grant()).status,200);
    assert.deepEqual((await call("device-delegations","b")).body,{role:"administrator",members:[{username:"owner",enabled:true,revision:1}]});
    assert.equal((await call("device-management","b")).body.devices.length,1);
    assert.equal((await call("device-management","b")).body.devices[0].label,"Phone");
    assert.equal((await issue("owner","away")).status,422);
    for(const name of ["second","other","employee","viewer","reader"]) assert.equal((await issue(name)).status,422);
    assert.equal((await issue()).status,201);
    assert.equal((await issue()).status,422);
    assert.equal((await call("device-management/"+"d".repeat(32),"b","DELETE")).status,404);
    sql.exec("UPDATE sessions SET device_hash='first' WHERE user_id='a'");
    assert.equal((await call("device-management/"+"a".repeat(32),"b","DELETE")).status,200);
    assert.equal((await call("device-delegations")).status,401);
    assert.equal(sql.prepare("SELECT role FROM family_memberships WHERE family_id='home' AND user_id='b'").get()?.role,"administrator");
    assert.equal((await call("device-management","d","POST",{username:"employee"})).status,201);
  }finally{sql.close();}
});

test("revoke consumes the link and cancels even an ongoing assisted recovery, later re-enabling cannot restore it",async()=>{
  const {sql,call,env,grant,issue,available}=await setup();
  try{
    const password=randomToken();
    sql.prepare("UPDATE users SET password_verifier=? WHERE id='a'").run(await passwordVerifier(password));
    const n=current();
    assert.equal((await grant(0,n-1)).status,200);
    const backupCode=(await issue()).body.path.split("=")[1];
    const recovery=await call("auth/recovery","x","POST",{username:"owner",backupCode,currentPassword:password});
    assert.equal(recovery.status,201);
    const enrollment=sql.prepare("SELECT encrypted_secret FROM recovery_enrollments").get();
    const newSecret=await decryptTotp(String(enrollment?.encrypted_secret),env.TOTP_KEY,"a");
    assert.equal((await grant(1,n-1)).body.code,"INVALID_TOTP");
    assert.equal((await grant(1,n)).status,200);
    assert.equal(available(),0);
    assert.equal((await issue()).status,422);
    assert.equal((await grant(2,n+1)).status,200);
    assert.equal(available(),0);
    const result=await call("auth/recovery/confirm","x","POST",{recovery:recovery.body.recovery,
      deviceName:"Replacement",code:await totpAt(newSecret,current())});
    assert.equal(result.status,401);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM available_recovery_codes WHERE code_hash='personal'").get()?.n,1);
    assert.equal((await issue()).status,201);
    assert.equal(available(),1);
    assert.throws(()=>sql.exec("DELETE FROM device_delegation_events"),/IMMUTABLE_DELEGATION/);
    assert.throws(()=>sql.exec("UPDATE device_delegation_events SET enabled=1"),/IMMUTABLE_DELEGATION/);
  }finally{sql.close();}
});

test("role change, loss of membership and account suspension permanently terminate an existing grant",async()=>{
  for(const change of [
    "UPDATE family_memberships SET revoked_at=1 WHERE user_id='a';UPDATE family_memberships SET revoked_at=NULL WHERE user_id='a'",
    "UPDATE family_memberships SET role='reader' WHERE user_id='b';UPDATE family_memberships SET role='administrator' WHERE user_id='b'",
    "DELETE FROM family_memberships WHERE user_id='b' AND family_id='home';INSERT INTO family_memberships VALUES ('home','b','administrator',NULL)",
    "UPDATE users SET disabled_at=1 WHERE id='a';UPDATE users SET disabled_at=NULL WHERE id='a'",
    "UPDATE users SET disabled_at=1 WHERE id='b';UPDATE users SET disabled_at=NULL WHERE id='b'",
  ]){
    const {sql,grant,issue,available,call}=await setup();
    try{
      assert.equal((await grant()).status,200);
      assert.equal((await issue()).status,201);
      sql.exec(change);
      assert.equal(available(),0);
      assert.equal((await issue()).status,422);
      assert.equal((await call("device-management","b")).body.devices.length,0);
      assert.equal((await call("device-delegations")).body.members[0].revision,2);
    }finally{sql.close();}
  }
});

test("only a fresh verified TOTP, same origin, live session and matching revision allow changes",async()=>{
  const {sql,call,grant,secret}=await setup();
  try{
    const body={username:"reader",enabled:true,revision:0,code:await totpAt(secret,current())};
    assert.equal((await call("device-delegations","a","PUT",body,"home","https://else.test")).status,403);
    assert.equal((await call("device-delegations","x")).status,401);
    assert.equal((await call("device-delegations","a","POST",body)).status,405);
    for(const actor of ["b","c","e","f"]) assert.equal((await call("device-delegations",actor,"PUT",body)).status,404);
    for(const username of ["viewer","employee","owner","second","other"])
      assert.equal((await call("device-delegations","a","PUT",{...body,username})).status,404);
    assert.equal((await call("device-delegations","a","PUT",{...body,ownerId:"d"})).status,400);
    const responses=await Promise.all([grant(),grant()]);
    assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM device_delegation_events").get()?.n,1);
    assert.equal((await grant(0)).status,409);
  }finally{sql.close();}
});

test("delegation checks its own bounded attempt budget",async()=>{
  const {sql,call,secret}=await setup();
  try{
    const valid=await Promise.all([-1,0,1,2].map(n=>totpAt(secret,current()+n)));
    const code=["111111","222222","333333","444444","555555"].find(item=>!valid.includes(item));
    const fail=()=>call("device-delegations","a","PUT",{username:"reader",enabled:true,revision:0,code});
    for(let i=0;i<5;i++) assert.equal((await fail()).body.code,"INVALID_TOTP");
    assert.equal((await fail()).status,429);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM device_delegation_events").get()?.n,0);
  }finally{sql.close();}
});

test("authorization is checked at the last write if the owner session ended during the challenge",async()=>{
  const {env,grant,sql}=await setup();
  try{
    const prepare=env.DB.prepare.bind(env.DB);
    env.DB.prepare=query=>{
      if(query.startsWith("INSERT INTO device_delegation_events")) sql.exec("UPDATE sessions SET revoked_at=1 WHERE user_id='a'");
      return prepare(query);
    };
    assert.equal((await grant()).status,409);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM device_delegation_events").get()?.n,0);
    assert.equal(sql.prepare("SELECT last_accepted_step n FROM totp_credentials WHERE user_id='a'").get()?.n,null);
  }finally{sql.close();}
});

test("withdrawal between verifying a replacement authenticator and applying recovery prevents account changes",async()=>{
  const {env,call,grant,issue,sql}=await setup();
  try{
    const password=randomToken();
    const verifier=await passwordVerifier(password);
    sql.prepare("UPDATE users SET password_verifier=? WHERE id='a'").run(verifier);
    assert.equal((await grant()).status,200);
    const backupCode=(await issue()).body.path.split("=")[1];
    const recovery=await call("auth/recovery","x","POST",{username:"owner",backupCode,currentPassword:password});
    assert.equal(recovery.status,201);
    const enrollment=sql.prepare("SELECT encrypted_secret FROM recovery_enrollments").get();
    const newSecret=await decryptTotp(String(enrollment?.encrypted_secret),env.TOTP_KEY,"a");
    const credential=()=>sql.prepare("SELECT encrypted_secret FROM totp_credentials WHERE user_id='a'").get()?.encrypted_secret;
    const before=credential();
    const batch=env.DB.batch.bind(env.DB);
    env.DB.batch=async statements=>{
      sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='b' AND family_id='home'");
      return batch(statements);
    };
    const result=await call("auth/recovery/confirm","x","POST",{recovery:recovery.body.recovery,
      deviceName:"Replacement",code:await totpAt(newSecret,current())});
    assert.equal(result.status,401);
    assert.equal(credential(),before);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM sessions WHERE user_id='a' AND revoked_at IS NULL").get()?.n,1);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM trusted_devices WHERE user_id='a' AND revoked_at IS NULL").get()?.n,1);
  }finally{sql.close();}
});
