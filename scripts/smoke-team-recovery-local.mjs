// Only reached through the isolated loopback fixture in smoke-team-race-local.mjs --recovery.
import assert from "node:assert/strict";
import {randomToken} from "../src/identity/crypto.ts";
import {enrollmentCode} from "./check-enrollment.ts";

export async function checkRecovery(request,owner,manager,scope){
  const username="temporary-cashier";
  const password=randomToken();
  const {body:{path}}=await request("invitations",manager,scope,201);
  const challenge=(await request("invitations/enroll",null,{token:path.split("=")[1],username,password},201)).body;
  const {cookie:original}=await request("invitations/confirm",null,
    {enrollment:challenge.enrollment,code:await enrollmentCode(challenge.setupKey)},201);
  const recovery="device-management?familyId=home";
  const grants="books/one/cashiers";
  const query="?familyId=home";
  const grant=async()=>(await request(grants+query,owner)).body.grants.find(g=>g.username===username).id;
  const begin=async()=>{
    const link=(await request(recovery,owner,{username},201)).body.path;
    return (await request("auth/recovery",null,{username,currentPassword:password,backupCode:link.split("=")[1]},201)).body;
  };
  const finish=async(attempt,status)=>request("auth/recovery/confirm",null,{
    recovery:attempt.recovery,deviceName:"Office mobile",code:await enrollmentCode(attempt.setupKey)},status);
  const prior=await begin();
  await request(grants+"/"+await grant()+query,manager,null,200,"DELETE");
  await request(recovery,owner,{username},422);
  await request(grants+query,owner,{username,accountIds:scope.accountIds},201);
  await finish(prior,401);
  const valid=await begin();
  await request(grants+"/"+await grant()+query,manager,{accountIds:["private","expense"]},200,"PUT");
  const {cookie:replacement,body}=await finish(valid,200);
  assert.equal(body.backupCodes.length,8);
  assert.ok(replacement);
  await request("auth/me",original,null,401);
  const accounts=(await request("books/one/accounts"+query,replacement)).body.accounts;
  assert.deepEqual(accounts.map(a=>a.id).sort(),["expense","private"]);
  const device=(await request(recovery,owner)).body.devices.find(d=>d.username===username);
  assert.equal(device.label,"Office mobile");
  await request("device-management/"+device.id+query,owner,null,200,"DELETE");
  await request("auth/me",replacement,null,401);
  await finish(valid,401);
  console.log("OK Wrangler y D1 · recuperación de caja, alcance actualizado, enlaces invalidados y bloqueo de teléfono");
}
