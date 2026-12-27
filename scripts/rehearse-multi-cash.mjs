// Run the existing HTTP smoke on one pinned source tree. Each invocation gets
// its own disposable D1. Do not retain worker output or synthetic identifiers.
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtempSync,readFileSync,readdirSync,renameSync,mkdirSync,writeFileSync,rmSync,symlinkSync} from "node:fs";
import {join} from "node:path";
import {createHash} from "node:crypto";

assert.equal(process.argv.length,2);
const root=join(import.meta.dirname,"..");
const dir=mkdtempSync("/tmp/finansas-multicash-");
const workspace=join(dir,"source");
const env={PATH:process.env.PATH,HOME:dir,XDG_CONFIG_HOME:dir,TMPDIR:dir,GIT_CONFIG_GLOBAL:"/dev/null",GIT_CONFIG_NOSYSTEM:"1",
  CI:"true",WRANGLER_SEND_METRICS:"false",WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
function snapshot(){
  const git=args=>{
    const result=spawnSync("git",args,{env,cwd:root,maxBuffer:32*1024*1024});
    assert.equal(result.status,0,"git archive local");
    return result.stdout;
  };
  const sha=git(["rev-parse","--verify","HEAD^{commit}"]).toString().trim();
  assert.match(sha,/^[a-f0-9]{40}$/);
  mkdirSync(workspace);
  const input=git(["archive",sha,"src","shared","public","package.json","scripts/multi-cash-load.mjs",
    "scripts/cash-cut-concurrency-local.mjs","migrations","wrangler.jsonc"]);
  assert.equal(spawnSync("tar",["-xf","-"],{env,cwd:workspace,input}).status,0);
  symlinkSync(join(root,"node_modules"),join(workspace,"node_modules"),"dir");
  const files=join(workspace,"migrations");
  // On a new, empty local D1, combine the same ordered schema into one
  // migration. Setup is outside the measured HTTP requests.
  const schema=readdirSync(files).filter(f=>f.endsWith(".sql")).sort().map(f=>readFileSync(join(files,f),"utf8")).join("\n");
  renameSync(files,join(dir,"source-migrations"));
  mkdirSync(files);
  writeFileSync(join(files,"0001_rehearsal.sql"),schema);
  const digest=createHash("sha256").update(schema).digest("hex");
  console.log(JSON.stringify({sha,schemaSha256:digest,node:process.version}));
}

function run(boxes,visits){
  const result=spawnSync(process.execPath,["scripts/cash-cut-concurrency-local.mjs"],{cwd:workspace,
    env:{...env,FINANSAS_LOAD_BOXES:String(boxes),FINANSAS_LOAD_VISITS:String(visits)},encoding:"utf8",maxBuffer:1024*1024});
  if(result.status!==0){
    const diagnostic=result.stderr.match(/migrations failed|seed failed|[a-z]+ [45]\d{2} [A-Z_]+|ENOTEMPTY|EMFILE|EPIPE|EADDRINUSE|EAGAIN|ECONNRESET|TimeoutError|AssertionError|fetch failed|Worker did not become ready|local worker startup failed|Wrangler dev exited early/ig);
    const line=result.stderr.match(/(?:multi-cash-load|cash-cut-concurrency-local)\.mjs:\d+/g);
    throw Error("Escenario "+boxes+"x"+visits+" interrumpido "+JSON.stringify({status:result.status,signal:result.signal,diagnostic,line}));
  }
  const [first,...rest]=result.stdout.trim().split("\n");
  const load=JSON.parse(first),control=JSON.parse(rest.join("\n"));
  const entries=boxes*visits;
  const retries=boxes*Math.ceil(visits/7);
  assert.ok(load.syntheticLocalHttp && load.boxes===boxes && load.visits===visits && load.entries===entries && load.closures===boxes);
  const expected={write:entries,retry:retries,close:boxes*2,readClose:boxes,report:boxes,denied:boxes*2};
  assert.deepEqual(Object.keys(load.metrics).sort(),Object.keys(expected).sort());
  for(const [key,n] of Object.entries(expected)){
    const row=load.metrics[key];
    assert.equal(row.n,n);
    assert.ok(Number.isSafeInteger(row.p95Ms) && Number.isSafeInteger(row.maxMs) && row.p95Ms>=0 && row.maxMs>=row.p95Ms);
  }
  for(const [key,value] of Object.entries({remoteUsed:false,canonicalDuplicateEntryIds:1,reportAttendanceRows:9,
      reportDistinctAttendanceIds:9,totalAttendanceMinor:"1800",cashMinor:"1400",transferMinor:"400",
      uniqueClosureIds:1,unauthorizedOtherAccountStatus:404,noPrivateNoteInReport:true}))assert.equal(control[key],value);
  assert.equal(control.closure.differenceMinor,"0");
  // Independent arithmetic projection of the fixture (1000 + 100*i + j).
  // The underlying smoke compares observed payment and closure totals by method.
  const expectedMinor=entries*(1000+50*(boxes-1)+(visits-1)/2);
  const p95=Object.fromEntries(Object.entries(load.metrics).map(([k,v])=>[k,v.p95Ms]));
  return {boxes,visits,entries,retries,closures:load.closures,denied:expected.denied,expectedMinor,p95};
}

function summarize(rows){
  const totals=Object.fromEntries(["entries","retries","closures","denied","expectedMinor"].map(key=>
    [key,rows.reduce((sum,r)=>sum+r[key],0)]));
  const dispersion=Object.fromEntries(Object.keys(rows[0].p95).map(key=>{
    const v=rows.map(r=>r.p95[key]).sort((a,b)=>a-b);
    assert.equal(v.length,4);
    const mean=v.reduce((a,b)=>a+b,0)/v.length;
    const sd=Math.sqrt(v.reduce((s,x)=>s+(x-mean)**2,0)/v.length);
    return [key,{min:v[0],median:(v[1]+v[2])/2,max:v[3],range:v[3]-v[0],sd:Number(sd.toFixed(1))}];
  }));
  return {boxes:rows[0].boxes,visits:rows[0].visits,totals,dispersion};
}
try{
  snapshot();
  const runs=[];
  for(let round=1;round<=4;round++){
    for(const [boxes,visits] of [[8,48],[12,96]]){
      const result=run(boxes,visits);
      runs.push(result);
      console.log(JSON.stringify({round,...result}));
    }
  }
  for(const boxes of [8,12])console.log(JSON.stringify(summarize(runs.filter(row=>row.boxes===boxes))));
}finally{rmSync(dir,{recursive:true,force:true});}
