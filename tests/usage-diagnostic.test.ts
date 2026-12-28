import {test} from "node:test";
import assert from "node:assert/strict";
import {adminUsage,usage,pressure} from "../src/usage.ts";

const account="b".repeat(32);
const marker="synthetic-private-value";
const valid={worker:[{sum:{requests:120}}],durable:[{sum:{requests:0}}],d1:[{sum:{rowsRead:400,rowsWritten:12}}]};
const graph=(data:unknown)=>Response.json({data:{viewer:{accounts:[data]}},private:marker});
test("only allowlisted diagnostic codes and bounded retry times reach administrators",async t=>{
  const start=Date.UTC(2026,1,1);
  let now=start;
  t.mock.method(Date,"now",()=>now);
  let calls=0;
  let reply:()=>Response=()=>graph(valid);
  t.mock.method(globalThis,"fetch",async()=>{calls++;return reply();});
  const errors:string[]=[];
  for(const method of ["error","warn","log"] as const)t.mock.method(console,method,(...args:unknown[])=>errors.push(String(args)));
  let id=0;
  const secret=()=>JSON.stringify({account,token:marker+(++id)});
  const check=async(code:string,config=secret(),retryAfterSeconds=300)=>{
    const result=await adminUsage(config);
    assert.deepEqual(result,{configured:true,snapshot:null,diagnostic:{code,retryAfterSeconds}});
    assert.equal(await usage(config),null);
    assert.equal(pressure(),undefined);
  };
  await check("DAY_START",secret(),901);
  now+=3600000;
  await check("CONFIG_JSON",marker);
  await check("ACCOUNT_FORMAT",JSON.stringify({account:marker,token:marker}));
  await check("TOKEN_FORMAT",JSON.stringify({account,token:"Bearer "+marker}));
  assert.equal(calls,0);
  for(const [status,code] of [[401,"AUTHENTICATION"],[403,"ACCESS_DENIED"],[429,"RATE_LIMIT"],[503,"UPSTREAM"],[400,"HTTP_ERROR"]] as const){
    reply=()=>new Response(marker,{status,headers:{"x-private":marker}});
    await check(code);
  }
  reply=()=>{throw new TypeError(marker);};
  await check("NETWORK");
  reply=()=>{throw new DOMException(marker,"TimeoutError");};
  await check("TIMEOUT");
  reply=()=>new Response(marker);
  await check("RESPONSE_FORMAT");
  reply=()=>Response.json({errors:[{message:marker,extensions:{code:marker}}]});
  await check("GRAPHQL");
  reply=()=>Response.json({errors:[{message:marker,extensions:{code:"FORBIDDEN"}}]});
  await check("ACCESS_DENIED");
  reply=()=>Response.json({data:{viewer:{accounts:[]}}});
  await check("ACCOUNT_SCOPE");
  for(const [key,code] of [["worker","NO_WORKERS_DATA"],["durable","NO_DURABLE_DATA"],["d1","NO_D1_DATA"]]){
    reply=()=>graph({...valid,[key]:[]});
    await check(code);
  }
  reply=()=>graph({...valid,worker:[{sum:{requests:marker}}]});
  await check("INVALID_METRIC");
  assert.deepEqual(errors,[]);
  // A background failure must remain diagnosable without an additional API call.
  const config=secret(),before=calls;
  reply=()=>new Response(marker,{status:403});
  await Promise.all([usage(config),usage(config)]);
  now+=20000;
  await check("ACCESS_DENIED",config,280);
  assert.equal(calls,before+1);
  now+=280000;
  reply=()=>graph(valid);
  const success=await adminUsage(config);
  assert.equal(calls,before+2);
  assert.equal(success.snapshot?.counts.durableRequests,0);
  assert.equal(pressure(),0);
  assert.ok(!("diagnostic" in success));
  assert.ok(!JSON.stringify(success).includes(marker));
  assert.ok(!JSON.stringify(success).includes(account));
  assert.deepEqual(errors,[]);
});

test("changing credentials bypasses prior readings without exposing identifiers in cache keys",async t=>{
  t.mock.method(Date,"now",()=>Date.UTC(2026,1,1,5));
  const saved=new Map<string,Response>();
  const keys:string[]=[];
  const original=Object.getOwnPropertyDescriptor(globalThis,"caches");
  t.after(()=>{
    if(original)Object.defineProperty(globalThis,"caches",original);
    else Reflect.deleteProperty(globalThis,"caches");
  });
  Object.defineProperty(globalThis,"caches",{configurable:true,value:{default:{
    async match(key:string){keys.push(key);return saved.get(key)?.clone();},
    async put(key:string,value:Response){saved.set(key,value);}
  }}});
  let calls=0;
  t.mock.method(globalThis,"fetch",async()=>++calls===1?graph(valid):new Response(marker,{status:401}));
  const config=JSON.stringify({account,token:marker});
  assert.ok((await adminUsage(config)).snapshot);
  const changed=JSON.stringify({account,token:marker+"-changed"});
  assert.equal((await adminUsage(changed)).diagnostic?.code,"AUTHENTICATION");
  assert.ok((await adminUsage(config)).snapshot);
  assert.equal(calls,2);
  assert.equal(saved.size,1);
  assert.equal(keys.length,3);
  for(const key of keys)assert.ok(!key.includes(marker)&&!key.includes(account));
  for(const response of saved.values()){
    const value=await response.text();
    assert.ok(!value.includes(marker)&&!value.includes(account));
  }
});
