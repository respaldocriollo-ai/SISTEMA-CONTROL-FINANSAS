import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {familyMembersRoute} from "../src/identity/family-members.ts";
import {encryptTotp,randomToken,totpAt} from "../src/identity/crypto.ts";

const origin="https://app.test";
async function setup(){
  const {sql}=await fixture();
  const env={DB:adapter(sql),TOTP_KEY:randomToken()};
  const secret=crypto.getRandomValues(new Uint8Array(20));
  sql.exec(`
    UPDATE users SET username=lower(username);
    UPDATE users SET username='manager' WHERE id='b';
    UPDATE family_memberships SET role='administrator' WHERE user_id='b';
    INSERT INTO users VALUES ('d','partner','unused',NULL),('e','employee','unused',NULL),('f','viewer','unused',NULL);
    INSERT INTO family_memberships VALUES ('home','d','owner',NULL),('home','f','reader',NULL),('away','b','administrator',NULL);
    INSERT INTO cashier_grants VALUES ('dormant','home','one','b','a',1,NULL),('active','home','one','e','b',1,NULL);
    INSERT INTO recovery_codes(code_hash,user_id,issued_by,family_id) VALUES
      ('home-link','b','a','home'),('away-link','b','c','away'),('private','b',NULL,NULL);
    INSERT INTO invitations(token_hash,family_id,created_by,role,created_at,expires_at,cashier_book_id) VALUES
      ('home-link','home','b','reader',1,9000000000000,'one'),('away-link','away','b','reader',1,9000000000000,'one'),
      ('owner-link','home','a','reader',1,9000000000000,NULL);
    INSERT INTO invitation_accounts VALUES ('home-link','home','one','cash'),('home-link','home','one','expense');
    INSERT INTO enrollments(token_hash,invite_hash,user_id,username,password_verifier,encrypted_secret,expires_at)
      VALUES ('pending','home-link','future','future','unused','unused',9000000000000);
    INSERT INTO telegram_links(id,user_id,chat_id,language,created_at,challenge_expires_at,start_update_id,linked_at)
      VALUES ('bot','b',42,'es',1,300001,1,2);
    INSERT INTO telegram_book_permissions(link_id,user_id,family_id,book_id,alias,role,grant_id,expense,report,updated_at) VALUES
      ('bot','b','home','one','local','administrator',NULL,1,1,1),
      ('bot','b','away','one','remote','administrator',NULL,1,1,1);
  `);
  sql.prepare("INSERT INTO totp_credentials VALUES ('a',?,'1',1,NULL)").run(await encryptTotp(secret,env.TOTP_KEY,"a"));
  const code=(offset=0)=>totpAt(secret,Math.floor(Date.now()/30000)+offset);
  async function call(user="a",body?:unknown,family="home",site=origin,query=""){
    const request=new Request(origin+"/api/v1/families/"+family+"/members"+query,{method:body?"POST":"GET",
      headers:{origin:site,cookie:"__Host-finansas_session="+user.repeat(64),"content-type":"application/json"},
      body:JSON.stringify(body)});
    const response=await familyMembersRoute(request,env,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json()};
  }
  const member={username:"manager",role:"administrator",code:await code()};
  const viewer={username:"viewer",role:"reader",code:member.code};
  const count=(table:string,where="1")=>sql.prepare("SELECT COUNT(*) n FROM "+table+" WHERE "+where).get()!.n;
  const history=(user="a",after="",family="home")=>call(user,undefined,family,origin,"?history=1&after="+after);
  return {env,sql,call,member,viewer,code,count,history};
}

test("only owner can read and withdraw readers or administrators in the selected family",async()=>{
  const {sql,call,member,viewer,env}=await setup();
  try{
    assert.deepEqual((await call()).body,{members:[{username:"manager",role:"administrator"},{username:"viewer",role:"reader"}],more:false});
    for(const actor of ["b","c"]){
      assert.equal((await call(actor)).status,404);
      assert.equal((await call(actor,viewer)).status,404);
    }
    assert.equal((await call("x")).status,401);
    assert.equal((await call("a",member,"away")).status,404);
    assert.equal((await call("a",member,"home","https://other.test")).status,403);
    for(const username of ["owner","partner","employee","other"]){
      assert.equal((await call("a",{...member,username})).status,404);
    }
    assert.equal((await call("a",{...member,role:"owner"})).status,400);
    assert.equal((await call("a",{...member,role:"reader"})).status,404);
    assert.equal((await call("a",{...member,code:""})).status,400);
    assert.equal((await call("a",{...member,extra:1})).status,400);
    env.TOTP_KEY="";
    assert.equal((await call("a",viewer)).status,503);
  }finally{sql.close();}
});

test("withdrawal is atomic, scoped and invalidates pending links, delegated recovery, dormant grants and Telegram",async()=>{
  const {sql,call,member,count}=await setup();
  try{
    sql.prepare("INSERT INTO device_delegation_events VALUES ('home','a','b',1,1,'owner',1,?)")
      .run(Math.floor(Date.now()/30000)-1);
    const saved=await call("a",member);
    assert.equal(saved.status,200);
    assert.ok(saved.body.revokedAt>0);
    assert.equal(count("family_memberships","revoked_at IS NOT NULL"),1);
    assert.equal(count("family_memberships","user_id='b' AND family_id='away' AND revoked_at IS NULL"),1);
    assert.equal(count("family_memberships","role='owner' AND revoked_at IS NULL"),3);
    assert.equal(count("invitations","revoked_by='a' AND token_hash='home-link'"),1);
    assert.equal(count("invitations","revoked_at IS NULL"),2);
    assert.equal(count("enrollments"),0);
    assert.equal(count("recovery_codes","consumed_at IS NOT NULL AND code_hash='home-link'"),1);
    assert.equal(count("recovery_codes","consumed_at IS NULL"),2);
    assert.equal(count("current_device_delegations","enabled=0"),1);
    assert.equal(count("cashier_grants","id='active' AND revoked_at IS NULL"),1);
    assert.equal(count("cashier_grants","id='dormant' AND revoked_at IS NOT NULL"),1);
    assert.equal(count("telegram_book_permissions","family_id='home' AND report=0 AND expense=0"),1);
    assert.equal(count("telegram_book_permissions","family_id='away' AND report=1 AND expense=1"),1);
    assert.equal(count("sessions","user_id='b' AND revoked_at IS NULL"),1);
    assert.equal(count("family_member_withdrawals","owner_id='a' AND member_id='b' AND member_role='administrator'"),1);
    assert.throws(()=>sql.exec("DELETE FROM family_member_withdrawals"),/IMMUTABLE_WITHDRAWAL/);
    assert.throws(()=>sql.exec("UPDATE family_member_withdrawals SET recorded_at=1"),/IMMUTABLE_WITHDRAWAL/);
    assert.equal((await call("a",member)).status,404);
  }finally{sql.close();}
});

test("one TOTP authorizes exactly one concurrent removal, failed writes roll back all effects",async()=>{
  const {sql,call,member,viewer,count}=await setup();
  try{
    sql.exec("CREATE TRIGGER synthetic_failure BEFORE UPDATE ON family_memberships BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
    await assert.rejects(call("a",member),/fixture failure/);
    assert.equal(count("family_member_withdrawals"),0);
    assert.equal(count("invitations","revoked_at IS NOT NULL"),0);
    assert.equal(count("enrollments"),1);
    assert.equal(count("totp_credentials","last_accepted_step IS NOT NULL"),0);
    sql.exec("DROP TRIGGER synthetic_failure");
    const replies=await Promise.all([call("a",member),call("a",viewer)]);
    assert.deepEqual(replies.map(r=>r.status).sort(),[200,401]);
    assert.equal(count("family_member_withdrawals"),1);
    assert.equal(count("family_memberships","revoked_at IS NOT NULL"),1);
  }finally{sql.close();}
});

test("history is scoped to owners and time/id pages hide credentials and user ids",async()=>{
  const {sql,call,member,history}=await setup();
  try{
    assert.equal((await history("b")).status,404);
    assert.equal((await history("c")).status,404);
    assert.equal((await history("x")).status,401);
    assert.equal((await history("a","invalid")).status,400);
    assert.equal((await history("a","f".repeat(48))).status,400);
    assert.equal((await call("a",member,"home",origin,"?history=1")).status,400);
    const {body:{revokedAt}}=await call("a",member);
    assert.deepEqual((await history("c","","away")).body,{withdrawals:[],nextCursor:null});
    assert.deepEqual((await history()).body,{withdrawals:[
      {username:"manager",revokedBy:"owner",role:"administrator",revokedAt}
    ],nextCursor:null});
    for(let i=0;i<21;i++){
      const owner="owner-"+i,reader="reader-"+i;
      for(const [id,role] of [[owner,"owner"],[reader,"reader"]]){
        sql.prepare("INSERT INTO users VALUES (?,?, 'unused',NULL)").run(id,id);
        sql.prepare("INSERT INTO family_memberships VALUES ('home',?,?,NULL)").run(id,role);
      }
      sql.prepare("INSERT INTO totp_credentials VALUES (?,'fixture','1',1,NULL)").run(owner);
      sql.prepare(`INSERT INTO family_member_withdrawals VALUES (?,'home',?,?,'reader',?,unixepoch()/30)`)
        .run(i.toString(16).padStart(32,"0"),owner,reader,revokedAt-1000);
    }
    const first=(await history()).body;
    assert.equal(first.withdrawals.length,20);
    assert.equal(first.withdrawals[0].username,"manager");
    assert.equal(first.withdrawals[1].username,"reader-20");
    assert.match(first.nextCursor,/^[a-f0-9]{48}$/);
    const last=(await history("a",first.nextCursor)).body;
    assert.equal(last.nextCursor,null);
    assert.deepEqual(last.withdrawals.map((r:{username:string})=>r.username),["reader-1","reader-0"]);
    assert.equal((await history("b",first.nextCursor)).status,404);
  }finally{sql.close();}
});

test("reader withdrawal succeeds and cannot remove any owner even when only one remains",async()=>{
  const {sql,call,viewer,count}=await setup();
  try{
    sql.exec("UPDATE family_memberships SET revoked_at=1 WHERE user_id='d'");
    assert.equal((await call("a",{...viewer,username:"owner"})).status,404);
    assert.equal((await call("a",viewer)).status,200);
    assert.equal(count("family_memberships","family_id='home' AND role='owner' AND revoked_at IS NULL"),1);
    assert.equal(count("family_member_withdrawals","member_id='f' AND member_role='reader'"),1);
    assert.deepEqual((await call()).body.members,[{username:"manager",role:"administrator"}]);
    assert.equal(count("invitations","revoked_at IS NOT NULL"),0);
  }finally{sql.close();}
});

test("five incorrect codes throttle the acting owner across targets",async()=>{
  const {sql,call,member,viewer,code,count}=await setup();
  try{
    const codes=await Promise.all([-1,0,1,2].map(n=>code(n)));
    const wrong=["000000","000001","000002","000003","000004"].find(s=>!codes.includes(s));
    for(let i=0;i<5;i++)assert.equal((await call("a",{...member,code:wrong})).status,401);
    assert.equal((await call("a",viewer)).status,429);
    assert.equal(count("family_member_withdrawals"),0);
    assert.equal(count("family_memberships","revoked_at IS NOT NULL"),0);
  }finally{sql.close();}
});
