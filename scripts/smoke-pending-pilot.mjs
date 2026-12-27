// Opt-in: issue and immediately revoke one synthetic read-only invitation.
// Never return the invitation URL, identifiers, session or server payloads.
import {readFileSync,lstatSync} from "node:fs";
import {createHash} from "node:crypto";
import {setTimeout as delay} from "node:timers/promises";
import {totpAt} from "../src/identity/crypto.ts";
const [mode,sha]=process.argv.slice(2);
const origin="https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev";
const file="/workspace/scratch/finansas-pilot-fixture/accounts.json";
const familyId="synthetic-pilot-finansas";
let cookie,id,stage="preflight",failed=false;
function check(ok){if(!ok)throw Error("Check failed");}
async function call(path,body,expected=200){
  const headers={origin,"content-type":"application/json",accept:"application/json"};
  if(cookie) headers.cookie=cookie;
  const res=await fetch(origin+"/api/v1/"+path,{method:body?"POST":"GET",headers,
    body:body?JSON.stringify(body):undefined,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(20000)});
  if(path==="auth/login") {
    cookie=res.headers.getSetCookie().map(v=>v.split(";")[0]).find(v=>/^__Host-finansas_session=[a-f0-9]{64}$/.test(v));
    check(cookie);
  }
  check(res.status===expected && res.headers.get("cache-control")==="no-store" && res.headers.get("x-finansas-version")===sha);
  return res.json();
}
async function revoke(){
  const result=await call("invitations/revoke",{familyId,id});
  check(result.id===id && result.revoked===true);
  id=null;
}
try{
  check(mode==="--pilot" && /^[a-f0-9]{40}$/.test(sha));
  const stat=lstatSync(file);
  check(stat.isFile() && (stat.mode&0o777)===0o600);
  const fixture=JSON.parse(readFileSync(file,"utf8"));
  const {owner}=fixture;
  check(fixture.family===familyId && createHash("sha256").update(owner.username).digest("hex")==="578f8f994f7c1bcf0102e928f5af6e53a6a16929a46b35ad782db6a18e1517a5");
  const health=await call("health");
  check(health.version===sha && health.dependencies?.d1==="ok");
  stage="authentication";
  await call("auth/login",{username:owner.username,password:owner.password,trust:false,
    code:await totpAt(Buffer.from(owner.totpHex,"hex"),Math.floor(Date.now()/30000))});
  check((await call("auth/me")).user.username===owner.username);
  const path="invitations?familyId="+familyId;
  const before=await call(path);
  check(!before.invitations.length && !before.nextCursor);
  stage="issue";
  await delay(12000);
  const start=new Date().toISOString();
  const link=await call("invitations",{familyId,role:"reader"},201);
  check(/^[a-f0-9]{32}$/.test(link.id));
  id=link.id;
  check(/^\/#invitation=[a-f0-9]{64}$/.test(link.path));
  const listed=await call(path);
  check(listed.invitations.length===1 && listed.invitations[0].id===id && listed.invitations[0].role==="reader");
  check(!JSON.stringify(listed).includes(link.path.slice(-64)));
  stage="revocation";
  await revoke();
  check(!(await call(path)).invitations.length);
  const end=new Date().toISOString();
  console.log(JSON.stringify({start,end,requests:4,issued:1,revoked:1}));
  await delay(12000);
}catch{
  failed=true;
  console.error("Synthetic invitation check failed at "+stage+". Verify pending links before rerunning.");
}finally{
  if(id && cookie) try{await revoke();}catch{failed=true;console.error("Verify synthetic pending invitation manually.");}
  if(cookie) try{await call("auth/logout",{});console.log(JSON.stringify({closed:true}));}catch{failed=true;console.error("Check synthetic session.");}
  if(failed) process.exitCode=1;
}
