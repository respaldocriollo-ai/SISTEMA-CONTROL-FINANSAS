import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {deviceManagement} from "../src/identity/device-management.ts";
import {deviceDelegationRoute} from "../src/identity/device-delegation.ts";
import {identityRoute} from "../src/identity/routes.ts";
import {cashiersRoute} from "../src/cashiers.ts";
import {familyMembersRoute} from "../src/identity/family-members.ts";
import {telegramContext} from "../src/integrations/telegram-permissions.ts";
import {encryptTotp,passwordVerifier,randomToken,totpAt} from "../src/identity/crypto.ts";
import {enrollmentCode} from "../scripts/check-enrollment.ts";

const origin="https://app.test";
const current=()=>Math.floor(Date.now()/30000);
async function setup(){
  const {sql}=await fixture();
  const env={DB:adapter(sql),TOTP_KEY:randomToken()};
  const password=randomToken();
  const secret=crypto.getRandomValues(new Uint8Array(20));
  sql.exec(`
    UPDATE users SET username=CASE id WHEN 'a' THEN 'owner' WHEN 'b' THEN 'partner' ELSE 'employee' END;
    UPDATE family_memberships SET role='administrator' WHERE user_id='b';
    INSERT INTO family_memberships VALUES ('away','b','reader',NULL);
    INSERT INTO cashier_grants VALUES ('old','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES ('old','home','one','cash'),('old','home','one','expense');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('home','one','second','Replacement','cash');
    INSERT INTO trusted_devices(token_hash,user_id,created_at,expires_at,public_id,label)
      VALUES ('owner-old','a',1,9000000000000,'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','Owner phone'),
        ('cash-old','c',1,9000000000000,'cccccccccccccccccccccccccccccccc','Cash phone');
    UPDATE sessions SET device_hash='cash-old' WHERE user_id='c';
    INSERT INTO recovery_codes(code_hash,user_id) VALUES ('personal','c');
    INSERT INTO telegram_links(id,user_id,chat_id,language,created_at,challenge_expires_at,start_update_id,linked_at)
      VALUES ('cashbot','c',88,'es',1,300001,1,2),('ownerbot','a',89,'es',1,300001,2,2);
    INSERT INTO telegram_book_permissions(link_id,user_id,family_id,book_id,alias,role,grant_id,expense,report,updated_at) VALUES ('cashbot','c','home','one','shop','cashier','old',1,0,2);
    INSERT INTO telegram_state VALUES ('cashbot',1,'{}',NULL,9000000000000);
  `);
  sql.prepare("UPDATE users SET password_verifier=?").run(await passwordVerifier(password));
  for(const user of ["a","b","c"])sql.prepare("INSERT INTO totp_credentials VALUES (?,?,'1',1,NULL)")
    .run(user,await encryptTotp(secret,env.TOTP_KEY,user));
  async function call(path:string,user:string,body?:unknown,method=body?"POST":"GET"){
    const request=new Request(origin+"/api/v1/"+path,{method,body:JSON.stringify(body),
      headers:{origin,"content-type":"application/json",cookie:"__Host-finansas_session="+user.repeat(64)}});
    const response=path.startsWith("auth/")?await identityRoute(request,env,new Headers()):
      path.startsWith("device-management")?await deviceManagement(request,env.DB,new Headers()):
      path.startsWith("device-delegations")?await deviceDelegationRoute(request,env,new Headers()):
      path.startsWith("families/")?await familyMembersRoute(request,env,new Headers()):
      await cashiersRoute(request,env.DB,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json(),cookie:response.headers.get("set-cookie")};
  }
  const issue=(username="employee",issuer="a")=>call("device-management?familyId=home",issuer,{username});
  async function challenge(username="employee",issuer="a"){
    const link=await issue(username,issuer);
    assert.equal(link.status,201);
    const backupCode=link.body.path.split("=")[1];
    const request={username,currentPassword:password,backupCode};
    const enrolled=await call("auth/recovery","x",request);
    assert.equal(enrolled.status,201);
    const confirm=async()=>call("auth/recovery/confirm","x",{recovery:enrolled.body.recovery,
      code:await enrollmentCode(enrolled.body.setupKey),deviceName:"Replacement"});
    return {confirm,request};
  }
  const remove=(id="old")=>call("books/one/cashiers/"+id+"?familyId=home","a",undefined,"DELETE");
  const grant=()=>call("books/one/cashiers?familyId=home","a",{username:"employee",accountIds:["cash","expense"]});
  const delegate=async()=>call("device-delegations?familyId=home","a",{
    username:"partner",enabled:true,revision:0,code:await totpAt(secret,current())},"PUT");
  const count=(table:string,condition="1")=>sql.prepare("SELECT COUNT(*) n FROM "+table+" WHERE "+condition).get()!.n;
  return {sql,env,issue,challenge,call,remove,grant,delegate,count,secret};
}

test("pending assisted QR stays invalid after last cashier grant is revoked and re-issued",async()=>{
  const {sql,challenge,issue,remove,grant,call,count}=await setup();
  try{
    const {confirm,request}=await challenge();
    assert.equal((await remove()).status,200);
    assert.equal((await issue()).status,422);
    assert.equal((await grant()).status,201);
    assert.equal((await confirm()).status,401);
    assert.equal((await call("auth/recovery","x",request)).status,401);
    assert.equal((await issue()).status,201);
    assert.equal(count("recovery_codes","code_hash='personal' AND consumed_at IS NULL"),1);
    assert.equal(count("sessions","user_id='c' AND revoked_at IS NULL"),1);
  }finally{sql.close();}
});

test("lost phone: the replacement keeps updated cash scope and revokes old devices and Telegram",async()=>{
  const {sql,env,call,issue,challenge,count}=await setup();
  try{
    assert.equal((await issue("employee","b")).status,422);
    const {confirm}=await challenge();
    const edit=await call("books/one/cashiers/old?familyId=home","a",{accountIds:["second","expense"]},"PUT");
    assert.equal(edit.status,200);
    const replacement=await confirm();
    assert.equal(replacement.status,200);
    assert.ok(replacement.cookie?.includes("__Host-finansas_device="));
    assert.equal(count("sessions","expires_at=(SELECT expires_at FROM trusted_devices WHERE token_hash=sessions.device_hash AND label='Replacement') AND revoked_at IS NULL"),1);
    assert.equal(replacement.body.backupCodes.length,8);
    assert.equal(count("sessions","device_hash='cash-old' AND revoked_at IS NULL"),0);
    assert.equal(count("trusted_devices","label='Replacement' AND user_id='c' AND revoked_at IS NULL"),1);
    assert.equal(count("cashier_grants","user_id='c' AND revoked_at IS NULL"),1);
    assert.equal((await call("auth/me","c")).status,401);
    assert.equal((await confirm()).status,401);
    assert.equal(await telegramContext(env.DB,88,Date.now())===null,true);
    assert.ok(await telegramContext(env.DB,89,Date.now()));
    assert.equal(count("telegram_state","link_id='cashbot'"),0);
  }finally{sql.close();}
});

test("delegated partner may replace only the consenting owner device, withdrawal invalidates both directions",async()=>{
  const {sql,delegate,call,issue,challenge,secret,count}=await setup();
  try{
    assert.equal((await issue("owner","b")).status,422);
    assert.equal((await delegate()).status,200);
    assert.equal((await issue("employee","b")).status,422);
    const owner=await challenge("owner","b");
    const partner=await challenge("partner","a");
    const result=await call("families/home/members","a",{username:"partner",role:"administrator",code:await totpAt(secret,current()+1)});
    assert.equal(result.status,200);
    assert.equal((await owner.confirm()).status,401);
    assert.equal((await partner.confirm()).status,401);
    assert.equal((await issue("owner","b")).status,422);
    assert.equal((await call("device-management/"+"a".repeat(32)+"?familyId=home","b",undefined,"DELETE")).status,404);
    assert.equal(count("family_memberships","user_id='b' AND family_id='away' AND revoked_at IS NULL"),1);
  }finally{sql.close();}
});

test("delegated administrator blocks the owner's named phone and helps recover it without viewing cashier devices",async()=>{
  const {sql,delegate,call,challenge,count,env}=await setup();
  try{
    sql.exec("UPDATE sessions SET device_hash='owner-old' WHERE user_id='a'");
    assert.equal((await delegate()).status,200);
    const devices=await call("device-management?familyId=home","b");
    assert.deepEqual(devices.body.devices.map((d:{label:string})=>d.label),["Owner phone"]);
    assert.equal((await call("device-management/"+"c".repeat(32)+"?familyId=home","b",undefined,"DELETE")).status,404);
    assert.equal((await call("device-management/"+"a".repeat(32)+"?familyId=home","b",undefined,"DELETE")).status,200);
    assert.equal((await call("auth/me","a")).status,401);
    const replacement=await challenge("owner","b");
    assert.equal((await replacement.confirm()).status,200);
    assert.equal(count("trusted_devices","user_id='a' AND revoked_at IS NULL AND label='Replacement'"),1);
    assert.equal(count("sessions","user_id='a' AND revoked_at IS NULL"),1);
    assert.equal(count("sessions","user_id='c' AND revoked_at IS NULL"),1);
    assert.equal(await telegramContext(env.DB,89,Date.now())===null,true);
    assert.ok(await telegramContext(env.DB,88,Date.now()));
  }finally{sql.close();}
});

test("another active cashier project preserves the family relationship and its recovery link",async()=>{
  const {sql,challenge,remove,issue}=await setup();
  try{
    sql.exec("INSERT INTO cashier_grants VALUES ('second','home','two','c','a',1,NULL)");
    const valid=await challenge();
    assert.equal((await remove()).status,200);
    assert.equal((await issue()).status,422);
    assert.equal((await valid.confirm()).status,200);
  }finally{sql.close();}
});
