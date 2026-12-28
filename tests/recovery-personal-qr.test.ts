import {test} from "node:test";
import assert from "node:assert/strict";
import {adapter,fixture} from "./planning-fixture.ts";
import {identityRoute} from "../src/identity/routes.ts";
import {encryptTotp,randomToken,tokenHash,totpSetup} from "../src/identity/crypto.ts";
import {enrollmentCode} from "../scripts/check-enrollment.ts";

// Personal recovery must work without a trusted cookie or any other person's help.
// Use the URI carried by the QR rather than the fallback text to generate the TOTP.
for(const [id,username] of [["a","owner"],["b","administrator"],["c","cashier"]]){
  test("personal backup rotates the authenticator and all codes for "+username,async()=>{
    const {sql}=await fixture();
    try {
      const env={DB:adapter(sql),TOTP_KEY:randomToken()};
      const secret=crypto.getRandomValues(new Uint8Array(20));
      sql.exec(`
        UPDATE family_memberships SET role='administrator' WHERE user_id='b';
        DELETE FROM family_memberships WHERE user_id='c';
        INSERT INTO cashier_grants VALUES ('grant','home','one','c','a',1,NULL);
        INSERT INTO cashier_accounts VALUES ('grant','home','one','cash');
      `);
      sql.prepare("UPDATE users SET username=? WHERE id=?").run(username,id);
      sql.prepare("INSERT INTO totp_credentials VALUES (?,?,'1',1,NULL)")
        .run(id,await encryptTotp(secret,env.TOTP_KEY,id));
      const original=[randomToken(),randomToken()];
      for(const code of original)sql.prepare("INSERT INTO recovery_codes(code_hash,user_id) VALUES (?,?)")
        .run(await tokenHash(code),id);
      const post=async(path:string,body:unknown)=>{
        const origin="https://app.test";
        const response=await identityRoute(new Request(origin+"/api/v1/auth/recovery"+path,{
          method:"POST",headers:{origin,"content-type":"application/json"},body:JSON.stringify(body),
        }),env,new Headers());
        assert.ok(response);
        return {status:response.status,body:await response.json()};
      };
      const start=(backupCode:string)=>post("",{username,backupCode,newPassword:randomToken()});
      const first=await start(original[0]);
      assert.equal(first.status,201);
      const uri=new URL(first.body.uri);
      assert.equal(uri.protocol,"otpauth:");
      assert.equal(uri.hostname,"totp");
      assert.equal(decodeURIComponent(uri.pathname),"/Sistema Control Finansas:"+username);
      const key=uri.searchParams.get("secret");
      assert.ok(key && key===first.body.setupKey && key!==totpSetup(secret,username).setupKey);
      const validCount=()=>sql.prepare("SELECT COUNT(*) AS n FROM available_recovery_codes WHERE user_id=?").get(id)!.n;
      assert.equal(validCount(),2);
      const confirmation={recovery:first.body.recovery,code:await enrollmentCode(key)};
      const done=await post("/confirm",confirmation);
      assert.equal(done.status,200);
      assert.equal(done.body.backupCodes.length,8);
      assert.equal(validCount(),8);
      assert.equal((await post("/confirm",confirmation)).status,401);
      for(const previous of original)assert.equal((await start(previous)).status,401);
      assert.equal((await start(done.body.backupCodes[0])).status,201);
      assert.equal(sql.prepare("SELECT COUNT(*) n FROM sessions WHERE token_hash=? AND revoked_at IS NULL")
        .get(await tokenHash(id.repeat(64)))!.n,0);
    } finally {sql.close();}
  });
}
