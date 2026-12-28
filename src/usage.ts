import {tokenHash} from "./identity/crypto.ts";
// Account-wide aggregates. The dedicated analytics secret never goes to a client.
// Do not persist telemetry in D1 or schedule jobs when nobody uses the app.
const query=`query DailyAccount($account:string, $start:Time, $end:Time) {
 viewer { accounts(filter:{accountTag:$account}) {
  worker: workersInvocationsAdaptive(limit:1, filter:{datetime_geq:$start, datetime_lt:$end}) {sum {requests}}
  durable: durableObjectsInvocationsAdaptiveGroups(limit:1, filter:{datetime_geq:$start, datetime_lt:$end}) {sum {requests}}
  d1: d1AnalyticsAdaptiveGroups(limit:1, filter:{datetime_geq:$start, datetime_lt:$end}) {sum {rowsRead rowsWritten}}
 } }
}`;
export const limits={requests:100000,durableRequests:100000,rowsRead:5000000,rowsWritten:100000};
type Counts=Record<keyof typeof limits,number>;
export function usageLevel(counts:Counts){
  const ratio=Math.max(...(Object.keys(limits) as (keyof Counts)[]).map(key=>{
    const n=counts[key];
    if(!Number.isSafeInteger(n)||n<0)throw Error("INVALID_METRIC");
    return n/limits[key];
  }));
  return [0.60,0.75,0.85,0.95].filter(threshold=>ratio>=threshold).length;
}
type Snapshot={counts:Counts,limits:Counts,end:string,level:number};
// Only these literal codes can cross the admin boundary. Never forward exceptions,
// GraphQL messages, request data, headers, cache contents or credentials.
type Failure="CONFIG_JSON"|"ACCOUNT_FORMAT"|"TOKEN_FORMAT"|"DAY_START"|"AUTHENTICATION"|
  "ACCESS_DENIED"|"RATE_LIMIT"|"UPSTREAM"|"HTTP_ERROR"|"NETWORK"|"TIMEOUT"|
  "RESPONSE_FORMAT"|"GRAPHQL"|"ACCOUNT_SCOPE"|"NO_WORKERS_DATA"|"NO_DURABLE_DATA"|
  "NO_D1_DATA"|"INVALID_METRIC"|"INTERNAL";
type Result={snapshot:Snapshot,until:number}|{snapshot:null,code:Failure,until:number};
let pending:Promise<Result>|undefined;
let latest:Result|undefined;
let source:string|undefined;

function graphFailure(errors:unknown[]):Failure{
  for(const error of errors){
    const code=(error as {extensions?:{code?:unknown}}|null)?.extensions?.code;
    if(code==="UNAUTHENTICATED")return "AUTHENTICATION";
    if(code==="FORBIDDEN"||code==="ACCESS_DENIED")return "ACCESS_DENIED";
    if(code==="RATE_LIMITED"||code==="TOO_MANY_REQUESTS")return "RATE_LIMIT";
  }
  return "GRAPHQL";
}

function snapshot(input:Counts,end:string):Snapshot{
  // Reconstruct the allowlisted fields even on cache hits.
  const {requests,durableRequests,rowsRead,rowsWritten}=input;
  const counts={requests,durableRequests,rowsRead,rowsWritten};
  return {counts,limits,end,level:usageLevel(counts)};
}

async function read(secret:string,now:number,scope:string):Promise<Result>{
  const fail=(code:Failure,until=now+300000):Result=>({snapshot:null,code,until});
  const start=new Date(now).setUTCHours(0,0,0,0);
  let config;
  try{config=JSON.parse(secret);}catch{return fail("CONFIG_JSON");}
  if(!config||typeof config!=="object"||Array.isArray(config))return fail("CONFIG_JSON");
  const {account,token}=config;
  if(typeof account!=="string"||!/^[0-9a-f]{32}$/.test(account))return fail("ACCOUNT_FORMAT");
  if(typeof token!=="string"||!/^[!-~]+$/.test(token))return fail("TOKEN_FORMAT");
  if(now-start<=900000)return fail("DAY_START",start+901000);
  const end=new Date(now-900000).toISOString();
  const edge=(globalThis.caches as CacheStorage & {default?:Cache}|undefined)?.default;
  const key="https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev/internal/usage/"+scope+"/"+start;
  try{
    const cached=await edge?.match(key);
    if(cached){
      const {until,snapshot:s}=await cached.json();
      const stamp=new Date(s.end).toISOString();
      if(Number.isSafeInteger(until)&&until>now&&until<=now+900000&&Date.parse(stamp)>=start&&stamp<=end)
        return {snapshot:snapshot(s.counts,stamp),until};
    }
  }catch{ /* A cache miss or damaged entry should not prevent a live check. */ }
  const signal=AbortSignal.timeout(4500);
  let body;
  try{
    // This Workers compatibility date rejects redirect: "error" before I/O.
    // Manual mode returns 3xx to the !res.ok guard without forwarding the bearer.
    const res=await fetch("https://api.cloudflare.com/client/v4/graphql",{method:"POST",redirect:"manual",
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},signal,
      body:JSON.stringify({query,variables:{account,start:new Date(start).toISOString(),end}})});
    if(res.status===401)return fail("AUTHENTICATION");
    if(res.status===403)return fail("ACCESS_DENIED");
    if(res.status===429)return fail("RATE_LIMIT");
    if(res.status>=500)return fail("UPSTREAM");
    if(!res.ok)return fail("HTTP_ERROR");
    body=await res.json();
  }catch(error){
    if(signal.aborted||error instanceof DOMException&&error.name==="TimeoutError")return fail("TIMEOUT");
    return fail(error instanceof SyntaxError?"RESPONSE_FORMAT":"NETWORK");
  }
  if(body?.errors!=null&&!Array.isArray(body.errors))return fail("RESPONSE_FORMAT");
  if(body?.errors?.length)return fail(graphFailure(body.errors));
  const accounts=body?.data?.viewer?.accounts;
  if(!Array.isArray(accounts))return fail("RESPONSE_FORMAT");
  if(accounts.length!==1||!accounts[0])return fail("ACCOUNT_SCOPE");
  const [data]=accounts;
  if(!data.worker?.[0]?.sum)return fail("NO_WORKERS_DATA");
  if(!data.durable?.[0]?.sum)return fail("NO_DURABLE_DATA");
  if(!data.d1?.[0]?.sum)return fail("NO_D1_DATA");
  let sample:Snapshot;
  try{
    sample=snapshot({requests:data.worker[0].sum.requests,durableRequests:data.durable[0].sum.requests,
      rowsRead:data.d1[0].sum.rowsRead,rowsWritten:data.d1[0].sum.rowsWritten},end);
  }catch{return fail("INVALID_METRIC");}
  const result={snapshot:sample,until:Math.min(now+900000,start+86400000)};
  try{await edge?.put(key,Response.json(result,{headers:{"Cache-Control":"max-age=900"}}));}
  catch{ /* A cache write is optional. */ }
  return result;
}

async function lookup(secret:string):Promise<Result>{
  const now=Date.now();
  // A previous credential's successful reading cannot validate a new one.
  // Keep raw configuration and account identifiers out of cache keys.
  let scope:string;
  try{scope=await tokenHash("usage:v2:"+secret);}
  catch{return {snapshot:null,code:"INTERNAL",until:now};}
  if(source!==scope){source=scope;latest=undefined;pending=undefined;}
  if(latest&&latest.until>now)return latest;
  const job=pending??=read(secret,now,scope).catch(():Result=>({snapshot:null,code:"INTERNAL",until:now+300000}));
  const result=await job;
  if(pending===job){latest=result;pending=undefined;}
  return result;
}
export async function usage(secret?:string){
  return secret?(await lookup(secret)).snapshot:null;
}
export async function adminUsage(secret?:string){
  if(!secret)return {configured:false,snapshot:null};
  const result=await lookup(secret);
  if(result.snapshot)return {configured:true,snapshot:result.snapshot};
  return {configured:true,snapshot:null,diagnostic:{
    code:result.code,retryAfterSeconds:Math.max(0,Math.ceil((result.until-Date.now())/1000))
  }};
}
export function pressure(){return latest&&latest.until>Date.now()?latest.snapshot?.level:undefined;}
