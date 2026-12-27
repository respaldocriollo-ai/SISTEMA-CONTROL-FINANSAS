import {test} from "node:test";
import assert from "node:assert/strict";
import {fixture,adapter} from "./planning-fixture.ts";
import {enrollmentCode} from "../scripts/check-enrollment.ts";
import {encryptTotp,randomToken,tokenHash,totpAt} from "../src/identity/crypto.ts";
import {platformInvitationsRoute} from "../src/identity/platform-invitations.ts";
import {invitationsRoute} from "../src/identity/invitations.ts";
import {booksRoute} from "../src/books.ts";

const site="https://app.test";
const cookie=(tab:string)=>"__Host-finansas_session="+tab.repeat(64);
for(const platform of [true,false]){
  test((platform?"platform":"team")+" invite replaces only the confirming session, without merging existing memberships",async()=>{
    const {sql}=await fixture();
    try{
      const env={DB:adapter(sql),TOTP_KEY:randomToken(),PLATFORM_ADMIN_ID:"a"};
      const secret=crypto.getRandomValues(new Uint8Array(20));
      sql.prepare("INSERT INTO totp_credentials VALUES ('a',?,'1',1,NULL)").run(await encryptTotp(secret,env.TOTP_KEY,"a"));
      sql.exec("INSERT INTO family_memberships VALUES ('away','b','reader',NULL)");
      sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,'b',1,9000000000000)")
        .run(await tokenHash("d".repeat(64)));
      async function post(path:string,body:unknown,tab="b"){
        const req=new Request(site+"/api/v1/"+(platform?"platform/":"")+"invitations"+path,{
          method:"POST",headers:{origin:site,"content-type":"application/json",cookie:cookie(tab)},body:JSON.stringify(body)});
        const reply=await (platform?platformInvitationsRoute:invitationsRoute)(req,env,new Headers());
        assert.ok(reply);
        return {status:reply.status,cookie:reply.headers.get("set-cookie"),data:await reply.json()};
      }
      async function books(session:string,status=200){
        const req=new Request(site+"/api/v1/books",{headers:{cookie:session}});
        const result=await booksRoute(req,env.DB,new Headers());
        assert.equal(result?.status,status);
        return (await result!.json()).books as Array<{familyId:string;id:string;role:string}>;
      }
      const initial=await books(cookie("b"));
      assert.equal(initial.length,3);
      const invitation=await post("",platform?{code:await totpAt(secret,Math.floor(Date.now()/30000))}
        :{familyId:"home",role:"reader"},"a");
      assert.equal(invitation.status,201);
      const enrollment=await post("/enroll",{username:"new.user",password:randomToken(),token:invitation.data.path.split("=")[1],
        ...(platform?{familyName:"Independent",homeName:"Own",currency:"USD",timeZone:"UTC"}:{})});
      assert.equal(enrollment.status,201);
      const body={enrollment:enrollment.data.enrollment,code:await enrollmentCode(enrollment.data.setupKey)};
      assert.deepEqual(await books(cookie("b")),initial);
      const race=await Promise.all([post("/confirm",body,"b"),post("/confirm",body,"d")]);
      const winner=race.findIndex(item=>item.status===201);
      assert.notEqual(winner,-1);
      assert.ok([404,409].includes(race[1-winner].status));
      assert.equal(race[1-winner].cookie,null);
      await books(cookie(winner?"d":"b"),401);
      assert.deepEqual(await books(cookie(winner?"b":"d")),initial);
      const fresh=await books(race[winner].cookie!);
      assert.equal(fresh.length,platform?1:2);
      assert.ok(fresh.every(row=>platform?!["home","away"].includes(row.familyId)&&row.role==="owner":
        row.familyId==="home"&&row.role==="reader"));
      assert.equal((await books(cookie("a"))).length,2);
      assert.equal(sql.prepare("SELECT COUNT(*) n FROM family_memberships WHERE user_id='b' AND revoked_at IS NULL").get()?.n,2);
    }finally{sql.close();}
  });
}
