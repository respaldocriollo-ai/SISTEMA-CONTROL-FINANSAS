import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {enrollmentCode} from "../scripts/check-enrollment.ts";
import {invitationExpiry} from "../src/identity/business-days.ts";
import {decryptTotp,encryptTotp,randomToken,tokenHash,totpAt,verifyPassword} from "../src/identity/crypto.ts";
import {platformInvitationsRoute,type PlatformInvitationEnvironment} from "../src/identity/platform-invitations.ts";
import {booksRoute} from "../src/books.ts";

const origin="https://app.test";
const root="/api/v1/platform/invitations";
const details={username:"new-owner",password:randomToken(),familyName:"New family",homeName:"Our home",
  currency:"PEN",timeZone:"America/Lima"};
async function setup(){
  const {sql}=await fixture();
  const db=adapter(sql);
  const key=randomToken();
  const secret=crypto.getRandomValues(new Uint8Array(20));
  const encrypted=await encryptTotp(secret,key,"a");
  sql.prepare("INSERT INTO totp_credentials VALUES ('a',?,'1',1,NULL)").run(encrypted);
  const env:PlatformInvitationEnvironment={DB:db,TOTP_KEY:key,PLATFORM_ADMIN_ID:"a",PLATFORM_INVITATION_EPOCH:"v1"};
  const code=(offset=0)=>totpAt(secret,Math.floor(Date.now()/30000)+offset);
  async function call(op="",body?:unknown,user="a",patch:Partial<PlatformInvitationEnvironment>={},site=origin) {
    const request=new Request(origin+root+op,{method:body?"POST":"GET",headers:{origin:site,
      "content-type":"application/json",cookie:user?"__Host-finansas_session="+user.repeat(64):""},body:JSON.stringify(body)});
    const result=await platformInvitationsRoute(request,{...env,...patch},new Headers());
    assert.ok(result);
    return {status:result.status,body:await result.json(),cookie:result.headers.get("set-cookie")};
  }
  async function issue(){
    const first=await call("",{code:await code()});
    assert.equal(first.status,201,JSON.stringify(first.body));
    return {id:first.body.id,token:first.body.path.split("=")[1] as string};
  }
  async function enroll(token:string,username=details.username) {
    const request=await call("/enroll",{...details,token,username},"");
    assert.equal(request.status,201,JSON.stringify(request.body));
    const {enrollment,setupKey,uri}=request.body;
    assert.equal(new URL(uri).searchParams.get("secret"),setupKey);
    assert.ok(request.body.expiresAt<=Date.now()+600000);
    return {enrollment,code:await enrollmentCode(setupKey)};
  }
  async function books(cookie:string){
    const result=await booksRoute(new Request(origin+"/api/v1/books",{headers:{cookie}}),db,new Headers());
    assert.ok(result);
    assert.equal(result.status,200);
    return (await result.json()).books;
  }
  const count=(table:string)=>sql.prepare("SELECT COUNT(*) n FROM "+table).get()!.n;
  return {sql,call,issue,enroll,code,count,books,key,secret};
}

test("platform management is off by default, role-independent, fresh MFA and metadata only",async()=>{
  const {sql,call,code}=await setup();
  try {
    for(const config of [{PLATFORM_ADMIN_ID:undefined},{PLATFORM_ADMIN_ID:"bad value"},{PLATFORM_INVITATION_EPOCH:""},
        {PLATFORM_ADMIN_ID:"c"},{TOTP_KEY:undefined}]){
      assert.deepEqual((await call("",undefined,"a",config)).body,{enabled:false,invitations:[]});
      assert.equal((await call("",{code:await code()},"a",config)).status,404);
    }
    assert.equal((await call("",undefined,"")).status,401);
    assert.equal((await call("",{code:await code()},"a",{},"https://elsewhere.test")).status,403);
    assert.equal((await call("",{code:await code(),familyId:"home"})).status,400);
    assert.equal((await call("",{code:await code()},"c")).status,404);
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='a'");
    const current=await code();
    const [a,b]=await Promise.all([call("",{code:current}),call("",{code:current})]);
    assert.deepEqual([a.status,b.status].sort(),[201,401]);
    const result=a.status===201?a:b;
    assert.match(result.body.path,/^\/#family-invitation=[a-f0-9]{64}$/);
    const token=result.body.path.split("=")[1];
    const stored=sql.prepare("SELECT * FROM platform_invitations").get()!;
    assert.equal(stored.token_hash,await tokenHash(token));
    assert.equal(stored.expires_at,invitationExpiry(Number(stored.created_at)));
    const before=sql.prepare("SELECT total_changes() n").get()!.n;
    const list=await call();
    assert.equal(sql.prepare("SELECT total_changes() n").get()!.n,before);
    assert.deepEqual(list.body,{enabled:true,invitations:[{id:result.body.id,createdAt:stored.created_at,expiresAt:stored.expires_at}]});
    assert.equal((await call("/revoke",{id:result.body.id,code:current})).body.code,"INVALID_TOTP");
    assert.equal((await call("/revoke",{id:result.body.id,code:await code(1)})).status,200);
    assert.deepEqual((await call()).body.invitations,[]);
    assert.equal((await call("/enroll",{...details,token},"")).status,404);
  }finally{sql.close();}
});

test("one enrollment wins, creates exactly one separate family, home, owner and backup set",async()=>{
  const {sql,call,issue,enroll,count,books,key}=await setup();
  try {
    const {token}=await issue();
    const left=await enroll(token);
    const right=await enroll(token,"second-owner");
    const pending=sql.prepare("SELECT encrypted_secret,user_id,password_verifier FROM platform_enrollments WHERE username=?")
      .get(details.username)!;
    assert.equal((await decryptTotp(String(pending.encrypted_secret),key,String(pending.user_id))).length,20);
    assert.ok(await verifyPassword(details.password,String(pending.password_verifier)));
    const receipts=await Promise.all([call("/confirm",left,""),call("/confirm",right,"")]);
    assert.deepEqual(receipts.map(r=>r.status).sort(),[201,404]);
    const winner=receipts.find(r=>r.status===201)!;
    assert.match(winner.cookie!,/^__Host-finansas_session=[a-f0-9]{64};.*Secure; HttpOnly; SameSite=Strict$/);
    assert.equal(winner.body.backupCodes.length,8);
    const scope=await books(winner.cookie!.split(";")[0]);
    assert.equal(scope.length,1);
    const [home]=scope;
    assert.equal(home.familyName,details.familyName);
    assert.equal(home.name,details.homeName);
    assert.equal(home.role,"owner");
    assert.equal(home.kind,"household");
    assert.equal(home.currency,"PEN");
    assert.equal(home.timeZone,"America/Lima");
    assert.equal(home.legalEntityId,null);
    assert.equal((await books("__Host-finansas_session="+"a".repeat(64))).some((b:{id:string})=>b.id===home.id),false);
    assert.deepEqual((await call()).body,{enabled:true,invitations:[]});
    assert.equal(count("users"),4);
    assert.equal(count("families"),3);
    assert.equal(count("books"),4);
    assert.equal(count("family_memberships"),4);
    assert.equal(count("platform_enrollments"),0);
    assert.equal(count("recovery_codes"),8);
    for(const backup of winner.body.backupCodes)
      assert.ok(sql.prepare("SELECT 1 FROM recovery_codes WHERE code_hash=?").get(await tokenHash(backup)));
    assert.equal((await call("/confirm",left,"")).status,404);
    assert.equal((await call("/enroll",{...details,token},"")).status,404);
    assert.throws(()=>sql.exec("DELETE FROM platform_invitations"),/IMMUTABLE_INVITATION/);
    assert.throws(()=>sql.exec("UPDATE platform_invitations SET receipt_nonce=NULL"),/INVITATION_UNAVAILABLE/);
  }finally{sql.close();}
});

test("scope changes and revocation stop an enrollment already holding its QR",async()=>{
  const {sql,issue,enroll,call,code,count}=await setup();
  try {
    const {id,token}=await issue();
    const confirm=await enroll(token);
    for(const config of [{PLATFORM_INVITATION_EPOCH:"v2"},{PLATFORM_ADMIN_ID:"b"},{PLATFORM_ADMIN_ID:undefined}]) {
      assert.equal((await call("/confirm",confirm,"",config)).status,404);
      assert.equal((await call("/enroll",{...details,token},"",config)).status,404);
    }
    assert.equal((await call("/revoke",{id,code:await code(1)})).status,200);
    assert.equal((await call("/confirm",confirm,"")).status,404);
    assert.equal(count("platform_enrollments"),0);
    assert.equal(count("families"),2);
  }finally{sql.close();}
});

test("wrong codes and untrusted values are bounded, disabled issuer cannot restore a link",async()=>{
  const {sql,call,issue,enroll,count,key}=await setup();
  try {
    const {token}=await issue();
    for(const patch of [{familyId:"home"},{homeName:" "},{currency:"XYZ"},{password:"short"},{username:"a b"},
      {timeZone:"No/SuchZone"},{timeZone:"+01:00"},{familyName:"x".repeat(121)},{role:"owner"}]){
      assert.equal((await call("/enroll",{...details,token,...patch},"")).status,400);
    }
    assert.equal((await call("/enroll",{...details,token,username:"owner"},"")).status,409);
    const input=await enroll(token);
    const stored=sql.prepare("SELECT user_id,encrypted_secret FROM platform_enrollments WHERE username=?").get(details.username)!;
    const seed=await decryptTotp(String(stored.encrypted_secret),key,String(stored.user_id));
    const codes=await Promise.all([-1,0,1,2].map(i=>totpAt(seed,Math.floor(Date.now()/30000)+i)));
    const wrong=["000000","000001","000002","000003","000004"].find(x=>!codes.includes(x))!;
    for(let i=0;i<5;i++) assert.equal((await call("/confirm",{...input,code:wrong},"")).status,401);
    assert.equal((await call("/confirm",input,"")).status,404);
    sql.exec("UPDATE users SET disabled_at=1 WHERE id='a'; UPDATE users SET disabled_at=NULL WHERE id='a'");
    assert.equal(count("platform_enrollments"),0);
    assert.equal((await call("/enroll",{...details,token},"")).status,404);
  }finally{sql.close();}
});

test("expired enrollment and failed book insertion leave no partial owner or family",async()=>{
  const {sql,issue,enroll,call,count}=await setup();
  try {
    const {token}=await issue();
    const expired=await enroll(token);
    sql.exec("UPDATE platform_enrollments SET expires_at=1");
    assert.equal((await call("/confirm",expired,"")).status,404);
    const current=await enroll(token);
    const users=count("users");
    sql.exec("CREATE TRIGGER synthetic_failure BEFORE INSERT ON books BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
    await assert.rejects(call("/confirm",current,""),/fixture failure/);
    assert.equal(count("users"),users);
    assert.equal(count("families"),2);
    assert.equal(count("available_platform_invitations"),1);
    sql.exec("DROP TRIGGER synthetic_failure");
    assert.equal((await call("/confirm",current,"")).status,201);
  }finally{sql.close();}
});

test("admin TOTP attempts are bounded",async()=>{
  const {sql,call,code}=await setup();
  try {
    const codes=await Promise.all([-1,0,1,2].map(i=>code(i)));
    const wrong=["000000","000001","000002","000003","000004"].find(x=>!codes.includes(x))!;
    for(let i=0;i<5;i++)assert.equal((await call("",{code:wrong})).status,401);
    assert.equal((await call("",{code:await code()})).status,429);
  }finally{sql.close();}
});

test("directory is restricted, archive restores only active access, never links or other families",async()=>{
  const {sql,call,code,books}=await setup();
  try{
    sql.exec(`INSERT INTO cashier_grants VALUES ('grant','home','one','c','a',1,NULL),('old','home','two','c','a',1,7);
      INSERT INTO invitations(token_hash,family_id,created_by,role,created_at,expires_at)
      VALUES ('pending','home','a','reader',1,9999999999999)`);
    assert.equal((await call("/directory",undefined,"")).status,401);
    assert.equal((await call("/directory",undefined,"b")).body.enabled,false);
    assert.equal((await call("/directory?family=home",undefined,"c")).body.members,undefined);
    const list=await call("/directory");
    assert.equal(list.body.families.length,2);
    const people=await call("/directory?family=home");
    assert.equal(people.body.members.length,3);
    assert.equal(people.body.members[2].projects,1);
    assert.doesNotMatch(JSON.stringify(people.body),/Shop|password|currency|cashier_grants/);
    const input={id:"home",code:await code()};
    assert.equal((await call("/archive",input,"b")).status,404);
    assert.equal((await call("/archive",input,"a",{},"https://other.test")).status,403);
    assert.equal((await call("/archive",input)).status,200);
    assert.equal((await call("/directory?family=home")).body.members.length,0);
    assert.equal((await books("__Host-finansas_session="+"b".repeat(64))).length,0);
    assert.equal((await call("/restore",input)).body.code,"INVALID_TOTP");
    assert.equal((await call("/restore",{id:"home",code:await code(1)})).status,200);
    assert.equal((await call("/directory?family=home")).body.members.length,3);
    assert.equal(sql.prepare("SELECT revoked_at FROM cashier_grants WHERE id='old'").get()!.revoked_at,7);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM available_invitations").get()!.n,0);
    assert.equal(sql.prepare("SELECT revoked_at FROM family_memberships WHERE family_id='away'").get()!.revoked_at,null);
  }finally{sql.close();}
});

test("platform removes a collaborator only in the selected family and protects owners",async()=>{
  const {sql,call,code}=await setup();
  try{
    sql.exec("INSERT INTO cashier_grants VALUES ('grant','home','one','c','a',1,NULL)");
    const input={id:"home",userId:"c",code:await code()};
    assert.equal((await call("/remove",{...input,id:"away"})).status,409);
    assert.equal((await call("/remove",input)).status,200);
    assert.equal((await call("/directory?family=home")).body.members.length,2);
    assert.equal((await call("/directory?family=away")).body.members.length,1);
  }finally{sql.close();}
});

test("expired links can be dismissed without reviving or erasing their audit record",async()=>{
  const {sql,call,code}=await setup();
  try{
    const {id}=await (async()=>{
      const result=await call("",{code:await code(-1)});
      assert.equal(result.status,201);
      return result.body;
    })();
    // Move only the fixture's timestamps back, retaining the production trigger.
    const trigger=sql.prepare("SELECT sql FROM sqlite_schema WHERE name='platform_invitation_end'").get()!.sql;
    sql.exec("DROP TRIGGER platform_invitation_end; UPDATE platform_invitations SET created_at=1,expires_at=2;");
    sql.exec(String(trigger));
    assert.deepEqual((await call("/directory")).body.expired,[{id,expiresAt:2}]);
    assert.equal((await call("/revoke",{code:await code(),id})).status,200);
    assert.deepEqual((await call("/directory")).body.expired,[]);
    assert.equal(sql.prepare("SELECT revoked_reason FROM platform_invitations").get()!.revoked_reason,"admin");
  }finally{sql.close();}
});

import {identityRoute} from "../src/identity/routes.ts";
import {passwordVerifier} from "../src/identity/crypto.ts";

for(const cashier of [false,true])test("platform recovery for "+(cashier?"cashier":"owner")+" requires existing password and fresh QR",async()=>{
  const {sql,key,code,call}=await setup();
  try{
    if(cashier)sql.exec("DELETE FROM family_memberships WHERE user_id='c'; INSERT INTO cashier_grants VALUES ('grant','away','one','c','a',1,NULL)");
    const password=randomToken();
    sql.prepare("UPDATE users SET username='other', password_verifier=? WHERE id='c'").run(await passwordVerifier(password));
    sql.prepare("INSERT INTO totp_credentials VALUES ('c',?,'1',1,NULL)").run(await encryptTotp(crypto.getRandomValues(new Uint8Array(20)),key,"c"));
    const input={id:"away",userId:"c",code:await code()};
    assert.equal((await call("/recover",input,"b")).status,404);
    assert.equal((await call("/recover",{...input,id:"home"})).status,409);
    const link=await call("/recover",input);
    assert.equal(link.status,201);
    assert.equal((await call("/recover",input)).status,401);
    const post=async(path:string,body:unknown,epoch="v1")=>{
      const res=await identityRoute(new Request(origin+"/api/v1/auth/recovery"+path,{
        method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body)
      }),{DB:adapter(sql),TOTP_KEY:key,PLATFORM_ADMIN_ID:"a",PLATFORM_INVITATION_EPOCH:epoch},new Headers());
      assert.ok(res);
      return {status:res.status,body:await res.json()};
    };
    const data={username:"other",backupCode:link.body.path.split("=")[1],currentPassword:password};
    assert.equal((await post("",{...data,currentPassword:"wrong"})).status,401);
    assert.equal((await post("",data,"changed")).status,401);
    const start=await post("",data);
    assert.equal(start.status,201);
    const confirm={recovery:start.body.recovery,code:await enrollmentCode(start.body.setupKey),deviceName:"New phone"};
    assert.equal((await post("/confirm",confirm,"changed")).status,401);
    assert.equal((await post("/confirm",confirm)).status,200);
    assert.equal((await post("",data)).status,401);
    assert.equal(sql.prepare("SELECT label FROM trusted_devices WHERE user_id='c'").get()?.label,"New phone");
  }finally{sql.close();}
});

test("usage snapshot requires active platform credentials and never substitutes fake zeroes",async()=>{
  const {sql,call}=await setup();
  try{
    assert.equal((await call("/usage",undefined,"")).status,401);
    assert.deepEqual((await call("/usage",undefined,"b")).body,{enabled:false,invitations:[]});
    assert.equal((await call("/usage",{})).status,405);
    assert.deepEqual((await call("/usage")).body,{configured:false,snapshot:null});
    const invalid=await call("/usage",undefined,"a",{CF_ANALYTICS:"bad"});
    assert.equal(invalid.body.diagnostic.code,"CONFIG_JSON");
    assert.equal(invalid.body.snapshot,null);
    assert.equal(invalid.body.configured,true);
    assert.deepEqual((await call("/usage",undefined,"b",{CF_ANALYTICS:"bad"})).body,{enabled:false,invitations:[]});
  }finally{sql.close();}
});
