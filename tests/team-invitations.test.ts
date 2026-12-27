import assert from "node:assert/strict";
import {test} from "node:test";
import {fixture,adapter} from "./planning-fixture.ts";
import {invitationsRoute} from "../src/identity/invitations.ts";

async function setup() {
  const {sql}=await fixture();
  const env={DB:adapter(sql)};
  const site="https://app.test";
  async function call(user:string,path:string,body?:unknown,origin=site) {
    const request=new Request(site+"/api/v1/invitations"+path,{
      method:body?"POST":"GET",body:JSON.stringify(body),
      headers:{origin,"content-type":"application/json",cookie:"__Host-finansas_session="+user.repeat(64)},
    });
    const response=await invitationsRoute(request,env,new Headers());
    assert.ok(response);
    return {status:response.status,body:await response.json()};
  }
  const list=(user:string,after="")=>call(user,"?familyId=home&after="+after);
  const revoke=(user:string,id:string)=>call(user,"/revoke",{familyId:"home",id});
  return {sql,call,list,revoke};
}

test("team invitations expose opaque ids and only authorized roles can revoke their scope",async()=>{
  const {sql,call,list,revoke}=await setup();
  try{
    const manager=await call("a","",{familyId:"home",role:"administrator"});
    const staff=await call("a","",{familyId:"home",role:"cashier",bookId:"one",accountIds:["cash","expense"]});
    for(const invitation of [manager,staff]){
      assert.equal(invitation.status,201);
      assert.match(invitation.body.id,/^[a-f0-9]{32}$/);
      assert.ok(!invitation.body.path.includes(invitation.body.id));
    }
    for(const actor of ["b","c"]){
      assert.equal((await list(actor)).status,404);
      assert.equal((await revoke(actor,staff.body.id)).status,404);
    }
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    const family=(await list("a")).body.invitations;
    assert.equal(family.length,2);
    const limited=(await list("b")).body.invitations;
    assert.equal(limited.length,1);
    assert.deepEqual(limited[0],{id:staff.body.id,role:"cashier",bookId:"one",bookName:"Shop",
      createdAt:limited[0].createdAt,expiresAt:staff.body.expiresAt});
    assert.equal((await revoke("b",manager.body.id)).status,404);
    assert.equal((await call("b","/revoke",{familyId:"home",id:staff.body.id},"https://other.test")).status,403);
    sql.exec("UPDATE ledger_accounts SET archived_at=1 WHERE id='cash'");
    assert.equal((await revoke("b",staff.body.id)).status,200);
    sql.exec("UPDATE ledger_accounts SET archived_at=NULL WHERE id='cash'");
    assert.equal((await revoke("a",staff.body.id)).status,404);
    assert.equal(sql.prepare("SELECT revoked_by FROM invitations WHERE revoked_at IS NOT NULL").get()?.revoked_by,"b");
    assert.throws(()=>sql.exec("UPDATE invitations SET revoked_at=NULL WHERE revoked_by='b'"),/INVALID_TEAM_REVOCATION/);
    assert.throws(()=>sql.exec("DELETE FROM invitations WHERE revoked_by='b'"),/IMMUTABLE_TEAM_REVOCATION/);
    assert.equal((await revoke("a",manager.body.id)).status,200);
    assert.deepEqual((await list("a")).body.invitations,[]);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM available_invitations").get()?.n,0);
  }finally{sql.close();}
});

test("team pagination handles timestamp ties, revoked cursors, expired and consumed rows",async()=>{
  const {sql,list,revoke}=await setup();
  try{
    for(let i=0;i<25;i++)sql.prepare(`INSERT INTO invitations
      (token_hash,family_id,created_by,role,created_at,expires_at,consumed_at)
      VALUES (?,'home','a','reader',?,?,?)`).run("test"+i,i<21?1:2,i===24?3:9000000000000,i===23?3:null);
    const page=(await list("a")).body;
    assert.equal(page.invitations.length,20);
    assert.equal(page.invitations[0].createdAt,2);
    assert.equal(page.invitations[2].createdAt,1);
    assert.match(page.nextCursor,/^[a-f0-9]{48}$/);
    assert.equal((await revoke("a",page.invitations[19].id)).status,200);
    const tail=(await list("a",page.nextCursor)).body;
    assert.equal(tail.invitations.length,3);
    assert.equal(tail.nextCursor,null);
    assert.equal(new Set([...page.invitations,...tail.invitations].map(r=>r.id)).size,23);
    for(const invalid of ["test","f".repeat(48)])assert.equal((await list("a",invalid)).status,400);
  }finally{sql.close();}
});
