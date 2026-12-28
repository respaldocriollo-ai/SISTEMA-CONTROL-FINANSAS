import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync,readdirSync} from "node:fs";
import {DatabaseSync} from "node:sqlite";
import {fixture,adapter} from "./planning-fixture.ts";
import {randomToken,tokenHash} from "../src/identity/crypto.ts";
import {enrollmentCode} from "../scripts/check-enrollment.ts";
import {invitationsRoute} from "../src/identity/invitations.ts";
import {supervisorsRoute} from "../src/supervisors.ts";
import {cashiersRoute} from "../src/cashiers.ts";
import {authenticatedUser} from "../src/identity/routes.ts";
import {telegramPermissionRoute} from "../src/integrations/telegram-permissions.ts";

const site="https://app.test";
const session=(id:string)=>"__Host-finansas_session="+id.repeat(64);
const invite={role:"supervisor",familyId:"home",bookId:"one",accountIds:["cash"]};
const root="/books/one/supervisors";
const grant=(id:string)=>root+"/"+id+"?familyId=home";
const list=root+"?familyId=home";
async function setup(){
  const {sql}=await fixture();
  const env={DB:adapter(sql),TOTP_KEY:randomToken()};
  sql.exec(`UPDATE family_memberships SET role='administrator' WHERE user_id='b';
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','second','Second','cash'),('home','two','cash','Third','cash'),
      ('away','one','cash','Other family','cash');
    INSERT INTO books(family_id,id,name,kind,currency,time_zone) VALUES('home','private','Private','household','USD','UTC');`);
  async function call(path:string,body?:unknown,cookie=session("a"),method=body?"POST":"GET",origin=site){
    const request=new Request(site+"/api/v1"+path,{method,headers:{cookie,origin,"content-type":"application/json"},body:JSON.stringify(body)});
    const response=await invitationsRoute(request,env,new Headers())??
      await supervisorsRoute(request,env.DB,new Headers())??
      await cashiersRoute(request,env.DB,new Headers())??
      await telegramPermissionRoute(request,env.DB,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json(),cookie:response.headers.get("set-cookie")?.split(";")[0]};
  }
  async function enroll(username:string,account="cash"){
    const issued=await call("/invitations",{...invite,accountIds:[account]});
    assert.equal(issued.status,201);
    const token=issued.body.path.split("=")[1];
    const pending=await call("/invitations/enroll",{username,token,password:randomToken()},"");
    assert.equal(pending.status,201);
    const body={enrollment:pending.body.enrollment,code:await enrollmentCode(pending.body.setupKey)};
    return {body,id:issued.body.id};
  }
  async function register(username:string,account="cash"){
    const {body}=await enroll(username,account);
    const active=await call("/invitations/confirm",body,"");
    assert.equal(active.status,201);
    assert.equal(active.body.username,username);
    assert.ok(active.body.backupCodes.length);
    assert.ok(active.cookie);
    assert.equal((await call("/invitations/confirm",body,"")).status,404);
    const user=await authenticatedUser(new Request(site,{headers:{cookie:active.cookie}}),env.DB);
    assert.ok(user);
    return {id:user.id,cookie:active.cookie};
  }
  return {sql,call,enroll,register,env};
}

test("owner-only individual supervision invitation expires after eight days, can be cancelled during enrollment, and fails closed on downgrade",async()=>{
  const {sql,call,enroll}=await setup();
  try {
    for(const issuer of ["b","c"]) assert.notEqual((await call("/invitations",invite,session(issuer))).status,201);
    for(const change of [{accountIds:["cash","expense"]},{accountIds:[]},{accountIds:["cash","cash"]},
      {bookId:"private"},{familyId:"away"},{accountIds:["unknown"]}])
      assert.notEqual((await call("/invitations",{...invite,...change})).status,201);
    const {body,id}=await enroll("first.demo");
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM available_invitations").get()?.n,0);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM available_team_invitations").get()?.n,1);
    const pending=(await call("/invitations?familyId=home")).body.invitations;
    assert.equal(pending.length,1);
    assert.equal(pending[0].role,"supervisor");
    assert.equal(pending[0].bookId,"one");
    assert.equal(pending[0].expiresAt-pending[0].createdAt,8*86400000);
    assert.deepEqual((await call("/invitations?familyId=home",undefined,session("b"))).body.invitations,[]);
    const cancel={familyId:"home",id};
    assert.equal((await call("/invitations/revoke",cancel,session("b"))).status,404);
    sql.exec("UPDATE ledger_accounts SET archived_at=1 WHERE family_id='home' AND book_id='one' AND id='cash'");
    assert.equal((await call("/invitations/confirm",body,"")).status,404);
    sql.exec("UPDATE ledger_accounts SET archived_at=NULL WHERE id='cash'");
    assert.equal((await call("/invitations/revoke",cancel)).status,200);
    assert.equal((await call("/invitations/confirm",body,"")).status,404);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM supervisor_grants").get()?.n,0);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM users WHERE username='first.demo'").get()?.n,0);
  } finally {sql.close();}
});

test("two dedicated supervisors cannot gain family, cashier or Telegram access; edits replace scope atomically and final withdrawal expires sessions",async()=>{
  const {sql,call,register,env}=await setup();
  try{
    const first=await register("first.demo");
    const second=await register("second.demo","second");
    const active=async(cookie:string)=>authenticatedUser(new Request(site,{headers:{cookie}}),env.DB);
    const scope=()=>sql.prepare("SELECT account_id FROM active_supervisor_accounts WHERE user_id=? ORDER BY book_id").all(first.id).map(a=>a.account_id);
    assert.deepEqual(scope(),["cash"]);
    const grants=(await call(list)).body.grants;
    assert.equal(grants.length,2);
    const original=grants.find((item:{username:string})=>item.username==="first.demo");
    assert.deepEqual(original.accounts,[{id:"cash",name:"Cash",kind:"cash",archivedAt:null}]);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM family_memberships WHERE user_id=?").get(first.id)?.n,0);
    assert.equal(sql.prepare("SELECT COUNT(*) n FROM cashier_grants WHERE user_id=?").get(first.id)?.n,0);
    const added={username:"first.demo",accountIds:["cash"]};
    const other="/books/two/supervisors?familyId=home";
    const next={accountIds:["second"]};
    for(const cookie of [session("b"),session("c"),first.cookie,second.cookie]){
      assert.equal((await call(list,undefined,cookie)).status,404);
      assert.equal((await call(other,added,cookie)).status,404);
      assert.equal((await call(grant(original.id),next,cookie,"PUT")).status,404);
      assert.equal((await call(grant(original.id),undefined,cookie,"DELETE")).status,404);
    }
    assert.equal((await call(other,added,session("a"),"POST","https://evil.test")).status,403);
    assert.equal((await call(root+"?familyId=away",added,session("c"))).status,422);
    assert.equal((await call(other,{...added,username:"missing"})).status,422);
    assert.equal((await call("/books/one/cashiers?familyId=home",{...added,accountIds:["cash","expense"]})).status,422);
    assert.throws(()=>sql.prepare("INSERT INTO family_memberships VALUES ('home',?,'reader',NULL)").run(first.id),/SUPERVISOR_ROLE_CONFLICT/);
    assert.throws(()=>sql.prepare("INSERT INTO cashier_grants VALUES ('g','home','one',?,'a',1,NULL)").run(first.id),/SUPERVISOR_ROLE_CONFLICT/);
    assert.throws(()=>sql.prepare(`INSERT INTO supervisor_grants(id,family_id,book_id,user_id,granted_by,created_at,account_ids)
      VALUES ('cross','away','one',?,'c',1,'["cash"]')`).run(first.id),/SUPERVISOR_SCOPE_INVALID/);
    sql.prepare(`INSERT INTO telegram_links(id,user_id,language,chat_id,created_at,challenge_expires_at,start_update_id,linked_at)
      VALUES ('link',?,'es',31,1,300001,4,1000)`).run(first.id);
    assert.equal((await call("/books/one/telegram?familyId=home",undefined,first.cookie)).status,404);
    assert.equal((await call("/books/one/telegram?familyId=home",{linkId:"link",revision:1,alias:"x",expense:false,report:true},first.cookie,"PUT")).status,409);
    assert.equal((await call(grant(original.id),{accountIds:["expense"]},session("a"),"PUT")).status,422);
    assert.deepEqual(scope(),["cash"]);
    const update=await call(grant(original.id),next,session("a"),"PUT");
    assert.equal(update.status,200);
    assert.notEqual(update.body.grant.id,original.id);
    assert.deepEqual(scope(),["second"]);
    assert.equal((await call(grant(original.id),next,session("a"),"PUT")).status,409);
    assert.equal((await call(grant(original.id),undefined,session("a"),"DELETE")).status,404);
    assert.ok(await active(first.cookie));
    const extra=await call(other,added);
    assert.equal(extra.status,201);
    assert.deepEqual(scope(),["second","cash"]);
    assert.equal((await call(grant(update.body.grant.id),undefined,session("a"),"DELETE")).status,200);
    assert.deepEqual(scope(),["cash"]);
    assert.ok(await active(first.cookie));
    sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,1,9000000000000)")
      .run(await tokenHash("d".repeat(64)),first.id);
    assert.equal((await call("/books/two/supervisors/"+extra.body.grant.id+"?familyId=home",undefined,session("a"),"DELETE")).status,200);
    assert.deepEqual(scope(),[]);
    assert.equal(await active(first.cookie),null);
    assert.equal(await active(session("d")),null);
    assert.ok(await active(second.cookie));
    assert.equal((await call(other,added)).status,201);
    assert.equal(await active(first.cookie),null);
    assert.equal(await active(session("d")),null);
  }finally{sql.close();}
});

test("0059 preserves the 0058 schema's live invitation, cashier scope and Telegram flags",()=>{
  const db=new DatabaseSync(":memory:");
  try{
    const dir=new URL("../migrations/",import.meta.url);
    for(const file of readdirSync(dir).filter(f=>f.endsWith(".sql") && f<"0059").sort())db.exec(readFileSync(new URL(file,dir),"utf8"));
    db.exec(`INSERT INTO families VALUES ('demo','Demo');
      INSERT INTO users VALUES ('a','owner','unused',NULL),('b','cashier','unused',NULL);
      INSERT INTO family_memberships VALUES ('demo','a','owner',NULL);
      INSERT INTO books(family_id,id,name,kind,currency,time_zone) VALUES('demo','one','Demo','project','USD','UTC');
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES ('demo','one','cash','Cash','cash');
      INSERT INTO cashier_grants VALUES ('g','demo','one','b','a',1,NULL);
      INSERT INTO cashier_accounts VALUES ('g','demo','one','cash');
      INSERT INTO invitations(token_hash,family_id,created_by,role,created_at,expires_at)
        VALUES ('x','demo','a','reader',1,9000000000000);
      INSERT INTO telegram_links(id,user_id,language,chat_id,created_at,challenge_expires_at,start_update_id,linked_at)
        VALUES ('l','b','es',23,1,300001,4,1000);
      INSERT INTO telegram_book_permissions VALUES ('l','b','demo','one','test','cashier','g',1,0,1000,1,1);`);
    const before=["available_invitations","cashier_grants","cashier_accounts","telegram_book_permissions"].map(table=>{
      const columns=db.prepare("PRAGMA table_info("+table+")").all().map(r=>r.name).join(",");
      const query="SELECT "+columns+" FROM "+table;
      return {query,rows:db.prepare(query).all()};
    });
    db.exec(readFileSync(new URL("0059_cash_supervisors.sql",dir),"utf8"));
    for(const {query,rows} of before)assert.deepEqual(db.prepare(query).all(),rows);
    assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
    assert.deepEqual(db.prepare("SELECT * FROM active_supervisor_accounts").all(),[]);
  }finally{db.close();}
});
