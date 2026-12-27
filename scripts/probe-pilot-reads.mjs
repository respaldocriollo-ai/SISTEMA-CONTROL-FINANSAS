// Opt-in synthetic pilot. Queries are strictly allowlisted. No secrets or ledger rows in output.
import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {setTimeout as delay} from "node:timers/promises";
import {totpAt} from "../src/identity/crypto.ts";

const [sha,selection="trial,statement,calendar,consolidated,alerts",count="5"]=process.argv.slice(2);
assert.match(sha??"",/^[a-f0-9]{40}$/);
assert.match(count,/^(?:[1-9]|10)$/);
const fixture=JSON.parse(readFileSync("/workspace/scratch/finansas-pilot-fixture/accounts.json","utf8"));
if(fixture.family!=="synthetic-pilot-finansas" || fixture.owner.username!=="finansas-prueba-titular") throw Error("Invalid pilot fixture");
const {book,cash,family,owner}=fixture;
for(const key of [book,cash]) assert.match(key,/^[\w-]{1,128}$/);
const origin="https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev";
const root="books/"+book+"/";
const scope="?familyId="+family;
const period=scope+"&from=2025-11-19&to=2025-12-19";
const paths={
  trial:root+"trial-balance"+period,
  statement:root+"accounts/"+cash+"/statement"+period,
  calendar:root+"calendar"+scope+"&month=2025-12",
  alerts:root+"notifications"+scope,
  consolidated:"reports/summary"+period+"&financing=1",
  contracts:root+"finance/contracts"+scope,
  summary:root+"summary"+period,
  report:root+"report"+period,
};
const list=selection.split(",");
assert.ok(list.length<=8 && new Set(list).size===list.length && list.every(key=>Object.hasOwn(paths,key)));
let cookie;
async function call(path,body){
  const res=await fetch(origin+"/api/v1/"+path,{
    redirect:"error",signal:AbortSignal.timeout(30000),
    method:body?"POST":"GET",headers:{origin,"Content-Type":"application/json",...(cookie?{cookie}:{})},
    body:body?JSON.stringify(body):undefined,
  });
  if(!res.ok) throw Error("Pilot HTTP "+res.status+" on "+(path.startsWith("auth/")?"authentication":"read"));
  if(path==="auth/login") {
    cookie=res.headers.getSetCookie().map(header=>header.split(";")[0]).find(c=>c.startsWith("__Host-finansas_session="));
    if(!cookie) throw Error("Missing session");
  }
  return res.status===204?null:res.json();
}
const health=await call("health");
if(health.version!==sha || health.dependencies?.d1!=="ok") throw Error("Unexpected release");
const at=()=>new Date().toISOString();
try{
  await call("auth/login",{username:owner.username,password:owner.password,trust:false,
    code:await totpAt(Uint8Array.from(Buffer.from(owner.totpHex,"hex")),Math.floor(Date.now()/30000))});
  for(const name of list){
    // Isolate D1 writes during login/logout from whole-second read windows.
    await delay(5100);
    const start=at();
    const latency=[];
    for(let i=0;i<Number(count);i++){
      const t=performance.now();
      const value=await call(paths[name]);
      latency.push(Math.round(performance.now()-t));
      assert.ok(value && !value.code);
      if(name==="trial") assert.ok(value.postingCount>0 && value.totals.debitMinor===value.totals.creditMinor);
      if(name==="statement") assert.ok(value.lines.length>0 && BigInt(value.openingMinor)+BigInt(value.netMinor)===BigInt(value.closingMinor));
      if(name==="calendar") assert.ok(value.days.length && Array.isArray(value.financeCash));
      if(name==="alerts") assert.ok(Array.isArray(value.notifications));
      if(name==="contracts") assert.equal(value.financeEventsEnabled,true);
    }
    console.log(JSON.stringify({name,start,end:at(),count:latency.length,latency}));
  }
}finally{
  if(cookie){
    await delay(5100);
    await call("auth/logout",{});
    console.log(JSON.stringify({closed:true}));
  }
}
