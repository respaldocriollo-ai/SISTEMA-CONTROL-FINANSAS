import {test} from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const {checkReleaseConfig}=await import("../scripts/check-release-config.mjs" as string);
const path=fileURLToPath(new URL("../scripts/check-release-config.mjs",import.meta.url));
const local={
  name:"sistema-control-finansas",main:"src/worker.ts",compatibility_date:"2025-04-01",
  compatibility_flags:["nodejs_compat"],assets:{directory:"./public",run_worker_first:["/api/*"]},
  durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
  migrations:[{tag:"password-executor-v1",new_sqlite_classes:["PasswordExecutor"]}],
  vars:{EMAIL_ENABLED:"false",APP_VERSION:"local"},
  d1_databases:[{binding:"DB",database_id:"00000000-0000-0000-0000-000000000000",database_name:"finansas-local",migrations_dir:"migrations"}]
};
const approved={accountId:"f".repeat(32),revision:"a".repeat(40),workerName:"sample-ledger",databaseName:"sample-books",
  databaseId:"11111111-aaaa-4bbb-8ccc-111111111111",workersDev:false};
const config={...local,account_id:approved.accountId,name:approved.workerName,workers_dev:false,preview_urls:false,
  vars:{...local.vars,APP_VERSION:approved.revision,TELEGRAM_ENABLED:"false",TELEGRAM_COMMANDS_ENABLED:"false",INVOICE_CONNECTOR_ENABLED:"false"},
  d1_databases:[{...local.d1_databases[0],database_name:approved.databaseName,database_id:approved.databaseId}]};
const review=(target:string,c:unknown,a?:unknown)=>checkReleaseConfig(target,JSON.stringify({config:c,approved:a}));
test("no default target, no implicit approval and no local/remote crossover",()=>{
  assert.equal(review("local",local),null);
  assert.equal(review("production",config,approved),null);
  for(const target of ["","prod","stage","pilot","local"])assert.ok(review(target,config,approved));
  for(const target of ["pilot","production"])assert.ok(review(target,local));
  assert.ok(review("production",config));
  assert.ok(review("local",{...local,account_id:approved.accountId}));
  assert.ok(review("local",{...local,d1_databases:config.d1_databases}));
  assert.ok(review("local",{...local,workers_dev:true}));
});
test("production compares all resource fields to an independent decision",()=>{
  for(const [k,value] of Object.entries(approved)){
    assert.ok(review("production",config,{...approved,[k]:typeof value==="boolean"?!value:"different"}));
    assert.ok(review("production",config,{...approved,[k]:undefined}));
  }
  for(const patch of [{preview_urls:true},{env:{}},{routes:[]},{keep_vars:true},{migrations:[]},{durable_objects:{}},
    {main:"other.js"},{assets:{directory:"./public"}},{d1_databases:[]},{d1_databases:[...config.d1_databases,...config.d1_databases]}]){
    assert.ok(review("production",{...config,...patch},approved));
  }
  for(const patch of [{remote:true},{binding:"OTHER"},{migrations_dir:"private"},{preview_database_id:approved.databaseId},
    {database_name:approved.databaseId},{database_id:approved.databaseName}]){
    assert.ok(review("production",{...config,d1_databases:[{...config.d1_databases[0],...patch}]},approved));
  }
  for(const name of ["local","sistema-control-finansas","sistema-control-finansas-piloto","project-dev","finansas-local"]){
    assert.ok(review("production",{...config,name},{...approved,workerName:name}));
  }
});
test("pilot remains pinned to its own database and finance sandbox",()=>{
  const name="sistema-control-finansas-piloto";
  const pilot={...approved,workerName:name,databaseName:name,workersDev:true};
  const candidate={...config,name,workers_dev:true,d1_databases:[{...config.d1_databases[0],database_name:name}]};
  assert.equal(review("pilot",candidate,pilot),"D1_ENVIRONMENT");
  const vars={...config.vars,FINANCE_EVENTS_ENABLED:"true"};
  assert.equal(review("pilot",{...candidate,vars},pilot),"UNSAFE_VARS");
  assert.equal(review("pilot",{...candidate,vars:{...vars,FINANCE_EVENTS_FAMILY:"synthetic-pilot-finansas"}},pilot),"D1_ENVIRONMENT");
  const approval={...pilot,financeScope:"all-authorized",telegramCommands:true};
  const live={EMAIL_ENABLED:"false",APP_VERSION:pilot.revision,FINANCE_EVENTS_ENABLED:"true",TELEGRAM_COMMANDS_ENABLED:"true"};
  for(const invalid of [pilot,{...pilot,financeScope:"all-authorized"},{...pilot,telegramCommands:true}]){
    assert.equal(review("pilot",{...candidate,vars:live},invalid),"UNSAFE_VARS");
  }
  assert.equal(review("pilot",{...candidate,vars:live},approval),"D1_ENVIRONMENT");
  for(const extra of [{FINANCE_EVENTS_FAMILY:"home"},{EMAIL_ENABLED:"true"},{TELEGRAM_ENABLED:"false"},{TELEGRAM_COMMANDS_ENABLED:"false"}]){
    assert.equal(review("pilot",{...candidate,vars:{...live,...extra}},approval),"UNSAFE_VARS");
  }
  assert.equal(review("production",{...candidate,vars:live},approval),"UNSAFE_VARS");
  assert.ok(review("production",candidate,pilot));
});
test("launch ignores neither extra bindings nor unknown vars, channels must be explicitly off",()=>{
  for(const key of ["TELEGRAM_ENABLED","TELEGRAM_COMMANDS_ENABLED","EMAIL_ENABLED","INVOICE_CONNECTOR_ENABLED"]){
    for(const value of [false,true,"true",undefined,"FALSE","0"]){
      assert.equal(review("production",{...config,vars:{...config.vars,[key]:value}},approved),"UNSAFE_VARS");
    }
  }
  for(const key of ["TOTP_KEY","TOKEN","INVOICE_CONNECTOR_SECRET","TELEGRAM_WEBHOOK_SECRET","EXTRA","FINANCE_EVENTS_ENABLED"]){
    assert.equal(review("production",{...config,vars:{...config.vars,[key]:"true"}},approved),"UNSAFE_VARS");
  }
});
test("CLI accepts only bounded UTF8 JSON and never echoes stdin, arguments or environment",()=>{
  const marker="SYNTHETIC_PRIVATE_MARKER";
  const run=(args:string[],input:string|Buffer)=>{
    const result=spawnSync(process.execPath,[path,...args],{input,encoding:"utf8",env:{TOTP_KEY:marker}});
    assert.doesNotMatch(result.stdout+result.stderr,/SYNTHETIC|sistema-control|Error:|00000000/);
    return result.status;
  };
  const valid=JSON.stringify({config:local});
  assert.equal(run(["local"],valid),0);
  assert.equal(run([],valid),2);
  assert.equal(run(["local",marker],valid),2);
  assert.equal(run(["local"],valid.replace('"APP_VERSION"', '"APP_VERSION":"true","APP_\\u0056ERSION"')),2);
  assert.equal(run(["local"],JSON.stringify({config:{...local,vars:{...local.vars,[marker]:marker}}})),1);
  for(const value of [marker,marker.repeat(1800),Buffer.from([0xff]),"null","[]","{}]"])assert.equal(run(["local"],value),2);
});
