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
type Result={snapshot:Snapshot|null,until:number};
let pending:Promise<Result>|undefined;
let latest:Result|undefined;
let source:string|undefined;
async function read(secret:string,now:number):Promise<Result>{
  const failure={snapshot:null,until:now+5*60000};
  const start=new Date(now).setUTCHours(0,0,0,0);
  if(now-start<=900000)return failure;
  const end=new Date(now-900000).toISOString();
  try{
    const {account,token}=JSON.parse(secret);
    if(!/^[0-9a-f]{32}$/.test(account)||typeof token!=="string"||!token)return failure;
    const edge=(globalThis.caches as CacheStorage & {default?:Cache}|undefined)?.default;
    const key="https://sistema-control-finansas-piloto.mundo-aventuras-saber.workers.dev/internal/usage/"+account+"/"+start;
    const cached=await edge?.match(key);
    if(cached){
      const result=await cached.json() as Result;
      if(result.until>now)return result;
    }
    const res=await fetch("https://api.cloudflare.com/client/v4/graphql",{method:"POST",redirect:"error",
      headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},signal:AbortSignal.timeout(4500),
      body:JSON.stringify({query,variables:{account,start:new Date(start).toISOString(),end}})});
    if(!res.ok)return failure;
    const body=await res.json();
    const accounts=body.data?.viewer?.accounts;
    if(body.errors?.length||accounts?.length!==1)return failure;
    const [accountData]=accounts;
    const counts={requests:accountData.worker[0].sum.requests,durableRequests:accountData.durable[0].sum.requests,
      rowsRead:accountData.d1[0].sum.rowsRead,rowsWritten:accountData.d1[0].sum.rowsWritten};
    const result={snapshot:{counts,limits,end,level:usageLevel(counts)},until:Math.min(now+900000,start+86400000)};
    await edge?.put(key,Response.json(result,{headers:{"Cache-Control":"max-age=900"}})).catch(()=>{});
    return result;
  }catch{return failure;}
}
export async function usage(secret?:string){
  if(!secret)return null;
  const now=Date.now();
  if(source!==secret){source=secret;latest=undefined;pending=undefined;}
  if(latest&&latest.until>now)return latest.snapshot;
  const job=pending??=read(secret,now);
  const result=await job;
  if(pending===job){latest=result;pending=undefined;}
  return result.snapshot;
}
export function pressure(){return latest&&latest.until>Date.now()?latest.snapshot?.level:undefined;}
