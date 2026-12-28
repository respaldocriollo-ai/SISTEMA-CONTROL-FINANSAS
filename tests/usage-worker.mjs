// Exercise actual workerd Request validation. No external network or real credentials.
import assert from "node:assert/strict";
import {build} from "esbuild";
import {Miniflare,convertV4MiniflareOptions} from "miniflare";

const {outputFiles}=await build({
  stdin:{resolveDir:process.cwd(),contents:`
    import {adminUsage} from "./src/usage.ts";
    export default {async fetch(request){
      Date.now=()=>Date.UTC(2026,1,1,12);
      const token=new URL(request.url).pathname.slice(1);
      return Response.json(await adminUsage(JSON.stringify({account:"b".repeat(32),token})));
    }};
  `},
  format:"esm",bundle:true,platform:"browser",write:false
});
const calls=[];
const mf=new Miniflare(convertV4MiniflareOptions({
  cf:false,telemetry:{enabled:false},host:"127.0.0.1",port:0,modules:true,
  compatibilityDate:"2025-04-01",compatibilityFlags:["nodejs_compat"],
  script:outputFiles[0].text,
  outboundService:async req=>{
    calls.push(req.url);
    assert.equal(req.url,"https://api.cloudflare.com/client/v4/graphql");
    assert.equal(req.method,"POST");
    if(req.headers.get("authorization")==="Bearer test-redirect")
      return Response.redirect("https://example.invalid/blocked",307);
    assert.equal(req.headers.get("authorization"),"Bearer test-success");
    return Response.json({data:{viewer:{accounts:[{
      worker:[{sum:{requests:123}}],durable:[{sum:{requests:0}}],d1:[{sum:{rowsRead:100,rowsWritten:3}}]
    }]}}});
  }
}));
try{
  const probe=async name=>(await mf.dispatchFetch("https://local.test/test-"+name)).json();
  const success=await probe("success");
  assert.equal(success.snapshot?.counts.requests,123,success.diagnostic?.code);
  const blocked=await probe("redirect");
  assert.equal(blocked.diagnostic?.code,"HTTP_ERROR");
  assert.equal(calls.length,2);
  console.log("workerd Analytics: valid reading and 307 rejected without forwarding credentials");
}finally{await mf.dispose();}
