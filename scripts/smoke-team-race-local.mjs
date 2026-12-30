// Disposable D1 + workerd. No developer .dev.vars, seed, pilot config, cookies or external requests.
import {enrollmentCode} from "./check-enrollment.ts";
import {encryptTotp} from "../src/identity/crypto.ts";
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {readdirSync,readFileSync,cpSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn,spawnSync} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";

const root=fileURLToPath(new URL("../",import.meta.url));
const dir=mkdtempSync(join(tmpdir(),"finansas-team-race-"));
const random=()=>randomBytes(32).toString("hex");
const sessions={owner:random(),manager:random(),reader:random(),outside:random()};

const wrangler=join(root,"node_modules/wrangler/bin/wrangler.js");
const env={PATH:process.env.PATH,HOME:dir,XDG_CONFIG_HOME:dir,WRANGLER_SEND_METRICS:"false",CI:"true",
  WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",WRANGLER_LOG:"error",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
let server;
try {
  const members=process.argv.includes("--members");
  const supervision=process.argv.includes("--supervisors");
  const scopes=process.argv.includes("--scope")||supervision;
  const devices=process.argv.includes("--devices");
  const resume=process.argv.includes("--resume");
  if(resume && members)throw Error("Run --resume separately from --members");
  for(const name of ["src","shared","public","migrations","node_modules/@noble/hashes"]) cpSync(join(root,name),join(dir,name),{recursive:true});
  const write=(name,data)=>writeFileSync(join(dir,name),data,{mode:0o600});
  write("entry.ts",`globalThis.fetch=async()=>{throw new Error("Outbound fetch disabled in local test")};
    export {default,PasswordExecutor} from "./src/worker.ts";`);
  write("wrangler.json",JSON.stringify({name:"finansas-team-race-local",main:"entry.ts",
    assets:members||scopes||resume||devices?{directory:"./public"}:undefined,
    compatibility_date:"2025-04-01",compatibility_flags:["nodejs_compat"],
    durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["PasswordExecutor"]}],
    d1_databases:[{binding:"DB",database_name:"team-race-local",database_id:"00000000-0000-0000-0000-000000000000"}]}));
  const key=random(),secret=crypto.getRandomValues(new Uint8Array(20));
  write(".dev.vars","TOTP_KEY="+key+"\n");
  const now=Date.now();
  write("migrations/9999_synthetic.sql",`

    INSERT INTO families VALUES ('home','Synthetic'),('other','Private');
    INSERT INTO users VALUES ('a','owner','unused',NULL),('b','manager','unused',NULL),
      ('c','reader','unused',NULL),('d','outside','unused',NULL);
    INSERT INTO totp_credentials VALUES ('a','${await encryptTotp(secret,key,"a")}','1',1,NULL);
    INSERT INTO family_memberships VALUES ('home','a','owner',NULL),('home','b','administrator',NULL),
      ('home','c','reader',NULL),('other','d','owner',NULL);
    ${resume?"INSERT INTO family_memberships VALUES ('other','b','reader',NULL);":""}
    INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES
      ('home','one','project','Local shop','USD','UTC'),('home','two','project','Hidden shop','USD','UTC'),
      ('other','one','project','Different shop','USD','UTC');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','cash','Money','cash'),('home','one','private','Bank','cash'),
      ('home','one','income','Sales','income'),('home','one','expense','Bills','expense');
    INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES
      ${Object.values(sessions).map((token,i)=>"('"+createHash('sha256').update(token).digest('hex')+"','"+'abcd'[i]+"',"+now+","+(now+300000)+")").join(",")};
  `);
  if(supervision)write("migrations/9999_zsupervision.sql",`
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','two','cash','Extra desk','cash'),('other','one','cash','Other family cash','cash');
    INSERT INTO journal_entries(family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,cash_account_id,
      category_account_id,note,idempotency_key,request_hash,payment_lines,attendance_record)
      VALUES ('home','one','visit','a','2025-01-01',10,'USD',3500,'income','cash','income','SECRET-NOTE','v','h',
        '[{"accountId":"cash","method":"cash","amountMinor":1500},{"accountId":"cash","method":"transfer","amountMinor":2000}]',1);
    INSERT INTO cash_account_closures(family_id,book_id,account_id,effective_date,id,closed_by,closed_at,currency,opening_cash_minor,
      counted_cash_minor,cash_net_minor,internal_cash_net_minor,transfer_net_minor,card_net_minor,other_net_minor,
      deposit_net_minor,credit_card_net_minor,debit_card_net_minor,unspecified_count,note)
      VALUES ('home','one','cash','2025-01-01','dayA','a',30,'USD',1000,2500,1500,0,2000,0,0,0,0,0,0,'SECRET-NOTE'),
      ('home','one','private','2025-01-01','dayB','a',31,'USD',9000,9000,0,0,0,0,0,0,0,0,0,'SECRET-NOTE');
  `);
  if(devices){
    const id=i=>i.toString(16).padStart(32,"0");
    write("migrations/9999_trusted.sql",`
      INSERT INTO trusted_devices(token_hash,user_id,created_at,expires_at,public_id,label) VALUES
        ${Array.from({length:52},(_,i)=>"('test-device-"+i+"','"+(i===51?"b":"a")+"',"+now+","+(now+15552000000)+",'"+id(i)+"','Phone "+i+"')").join(",")};
      UPDATE sessions SET device_hash='test-device-50' WHERE user_id='a';
      UPDATE sessions SET device_hash='test-device-51' WHERE user_id='b';
    `);
  }
  write("schema.sql",readdirSync(join(dir,"migrations")).filter(f=>f.endsWith(".sql")).sort()
    .map(f=>readFileSync(join(dir,"migrations",f),"utf8")).join("\n"));
  const migration=spawnSync(process.execPath,[wrangler,"d1","execute","DB","--local","--file=schema.sql"],{
    cwd:dir,env,timeout:90000,encoding:"utf8"});
  assert.equal(migration.status,0,"Error al migrar D1 temporal");
  const probe=createServer();
  probe.listen(0,"127.0.0.1");
  await once(probe,"listening");
  const port=probe.address().port;
  probe.close();
  await once(probe,"close");
  const origin="http://127.0.0.1:"+port;
  server=spawn(process.execPath,[wrangler,"dev","--local","--ip","127.0.0.1","--port",String(port),"--inspector-port","0"],
    {env,cwd:dir,stdio:"ignore"});
  const send=(path,options={})=>fetch(origin+"/api/v1/"+path,{...options,redirect:"error",signal:AbortSignal.timeout(30000)});
  for(let n=0;n<=100;n++){
    if(server.exitCode!==null || n===100) throw new Error("No se inició Wrangler local");
    if((await send("health",{signal:AbortSignal.timeout(500)}).catch(()=>null))?.ok) break;
    await wait(250);
  }
  async function request(path,user,body,status=200,method=body?"POST":"GET"){
    const response=await send(path,{method,body:body?JSON.stringify(body):undefined,headers:{
      "content-type":"application/json",origin,...(user?{cookie:"__Host-finansas_session="+user}:{})}});
    assert.ok([status].flat().includes(response.status),method+" "+path+" HTTP "+response.status);
    assert.equal(response.headers.get("cache-control"),"no-store");
    const cookie=response.headers.get("set-cookie")?.match(/__Host-finansas_session=([a-f0-9]{64})/i)?.[1];
    if(response.status>=400)assert.ok(!cookie);
    return {status:response.status,body:await response.json(),cookie};
  }
  await run();
  async function run(){
  const {owner,manager,reader,outside}=sessions;
  if(supervision){
    const {checkSupervision}=await import("./check-supervision.mjs");
    return checkSupervision(origin,owner);
  }
  const scope={familyId:"home",role:"cashier",bookId:"one",accountIds:["cash","income"]};
  if(devices){
    const {checkDeviceLabels}=await import("./smoke-devices-local.mjs");
    await checkDeviceLabels(origin,owner);
    await request("auth/me",manager,null,401);
    await request("auth/me",owner,null,401);
    return;
  }
  if(process.argv.includes("--recovery")){
    const {checkRecovery}=await import("./smoke-team-recovery-local.mjs");
    return checkRecovery(request,owner,manager,scope);
  }
  if(resume){
    const {checkResume}=await import("./smoke-resume-access-local.mjs");
    await checkResume(origin,manager,secret,code=>request("families/home/members",owner,
      {username:"manager",role:"administrator",code}));
    return;
  }
  const grants="books/one/cashiers";
  const list=async(user,status=200)=>(await request(grants+"?familyId=home",user,null,status)).body.grants;
  const issue=async(user,body=scope,status=201)=>
    (await request("invitations",user,body,status)).body.path?.split("=")[1];
  const enroll=async(token,username)=>{
    const {body}=await request("invitations/enroll",null,{token,username,password:random()},201);
    return {enrollment:body.enrollment,code:await enrollmentCode(body.setupKey)};
  };
  const confirm=input=>request("invitations/confirm",null,input,[201,404,409]);
  async function race(inputs){
    const replies=await Promise.all(inputs.map(confirm));
    assert.equal(replies.filter(r=>r.status===201).length,1);
    const winner=replies.find(r=>r.status===201);
    assert.ok(winner.cookie);
    assert.equal(winner.body.backupCodes.length,8);
    for(const r of replies.filter(r=>r!==winner))assert.equal(r.body.backupCodes,undefined);
    return winner;
  }
  const books=async(user)=>(await request("books",user)).body.books;
  const revoke=(id,user,status,family="home")=>
    request(grants+"/"+id+"?familyId="+family,user,null,status,"DELETE");
  await issue(manager,{familyId:"home",role:"administrator"},404);
  await issue(manager,{familyId:"home",role:"reader"},404);
  await issue(reader,scope,422);
  await issue(outside,scope,422);
  await issue(manager,{...scope,accountIds:["cash","missing"]},422);
  const token=await issue(manager);
  const inputs=await Promise.all(["assistant-a","assistant-b"].map(username=>enroll(token,username)));
  const winner=await race([...inputs,...inputs]);
  const assistant=winner.cookie;
  const visible=await books(assistant);
  assert.equal(visible.length,1);
  assert.equal(visible[0].id,"one");
  assert.equal(visible[0].role,"cashier");
  assert.equal(visible[0].familyName,null);
  const readScope=async(status=200)=>(await request("books/one/accounts?familyId=home",assistant,null,status))
    .body.accounts?.map(a=>a.id).sort();
  assert.deepEqual(await readScope(),scope.accountIds);
  for(const denied of ["one/summary?familyId=home","one/entries?familyId=home","two/accounts?familyId=home",
    "one/accounts?familyId=other"]) await request("books/"+denied,assistant,null,404);
  await issue(assistant,scope,422);
  await list(assistant,404);
  const active=await list(owner);
  assert.equal(active.length,1);
  const [{id,accounts,username}]=active;
  assert.equal(username,winner.body.username);
  assert.deepEqual(accounts.map(a=>a.id).sort(),scope.accountIds);
  for(const user of [assistant,reader,outside])await revoke(id,user,404);
  await revoke(id,outside,404,"other");
  assert.equal((await list(manager)).length,1);
  const revoked=await Promise.all([owner,manager,owner].map(user=>revoke(id,user,[200,404])));
  assert.deepEqual(revoked.map(r=>r.status).sort(),[200,404,404]);
  assert.deepEqual(await books(assistant),[]);
  await readScope(404);
  assert.deepEqual(await list(owner),[]);
  for(const input of inputs)assert.equal((await confirm(input)).status,404);
  await request("invitations/enroll",null,{token,username:"another",password:random()},404);

  // Only one active grant may win. Never merge disjoint requested categories.
  const candidates=[scope.accountIds,["cash","expense"]];
  const added=await Promise.all([owner,manager].map((user,i)=>request(grants+"?familyId=home",
    user,{username,accountIds:candidates[i]},[201,422])));
  assert.deepEqual(added.map(r=>r.status).sort(),[201,422]);
  const current=await list(manager);
  assert.equal(current.length,1);
  assert.deepEqual(current[0].accounts.map(a=>a.id).sort(),candidates[added.findIndex(r=>r.status===201)]);
  assert.deepEqual(await readScope(),candidates[added.findIndex(r=>r.status===201)]);
  await revoke(id,owner,404);
  assert.equal((await books(assistant)).length,1);
  if(scopes){
    const {checkCashierEdit}=await import("./smoke-cashier-edit-local.mjs");
    const previous=current[0].id;
    await checkCashierEdit(origin,owner,username);
    assert.deepEqual(await readScope(),["expense","private"]);
    const edit=(actor,grant,accounts,status)=>request(grants+"/"+grant+"?familyId=home",actor,
      {accountIds:accounts},status,"PUT");
    await edit(owner,previous,scope.accountIds,409);
    const latest=(await list(manager))[0].id;
    await edit(assistant,latest,scope.accountIds,404);
    await edit(owner,latest,["private","expense"],422);
    const results=await Promise.all([owner,manager].map((actor,i)=>edit(actor,latest,candidates[i],[200,409])));
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    assert.deepEqual(await readScope(),candidates[results.findIndex(r=>r.status===200)]);
    current[0]=(await list(manager))[0];
  }
  await revoke(current[0].id,manager,200);
  assert.deepEqual(await books(assistant),[]);
  await readScope(404);

  // Independent invitation tokens compete for the same normalized username.
  const invitees=await Promise.all(["administrator","reader"].map(async role=>
    enroll(await issue(owner,{familyId:"home",role}),"same-user")));
  const member=await race(invitees);
  const allowed=await books(member.cookie);
  assert.deepEqual(allowed.map(b=>b.id).sort(),["one","two"]);
  assert.ok(allowed.every(b=>b.familyId==="home" && b.role===allowed[0].role));
  assert.ok(["administrator","reader"].includes(allowed[0].role));
  await issue(member.cookie,{familyId:"home",role:"administrator"},404);
  const createPending=async()=>(await request("invitations",manager,scope,201)).body;
  const cancel=(id,user,status)=>request("invitations/revoke",user,{id,familyId:"home"},status);
  const pending=async user=>(await request("invitations?familyId=home",user)).body.invitations;
  const abandoned=await createPending();
  const abandonedToken=abandoned.path.split("=")[1];
  const first=await enroll(abandonedToken,"abandoned");
  assert.equal((await pending(manager))[0].id,abandoned.id);
  await cancel(abandoned.id,outside,404);
  const cancelled=await Promise.all([owner,manager].map(user=>cancel(abandoned.id,user,[200,404])));
  assert.deepEqual(cancelled.map(r=>r.status).sort(),[200,404]);
  assert.equal((await confirm(first)).status,404);
  await request("invitations/enroll",null,{token:abandonedToken,username:"abandoned",password:random()},404);

  // Race valid TOTP confirmation against owner cancellation. Only one may succeed.
  const disputed=await createPending();
  const finalInput=await enroll(disputed.path.split("=")[1],"race-cancel");
  const [grant,withdraw]=await Promise.all([confirm(finalInput),cancel(disputed.id,owner,[200,404])]);
  assert.equal(Number(grant.status===201)+Number(withdraw.status===200),1);
  assert.deepEqual(await pending(manager),[]);
  const remaining=await list(manager);
  assert.equal(remaining.length,grant.status===201?1:0);
  if(remaining.length)await revoke(remaining[0].id,owner,200);
  assert.equal((await confirm(finalInput)).status,404);
  await cancel(disputed.id,owner,404);
  if(members){
    const {checkMembers}=await import("./smoke-family-members-local.mjs");
    const open=await createPending();
    await checkMembers(origin,owner,secret);
    assert.deepEqual(await books(manager),[]);
    await request("invitations/enroll",null,{token:open.path.split("=")[1],username:"former",password:random()},404);
  }
  console.log("OK Wrangler y D1 locales · canje concurrente, aislamiento, revocación, reasignación y nombre único");
  }
} finally {
  if(server && server.exitCode===null && !server.signalCode){
    const closed=once(server,"exit");
    server.kill("SIGINT");
    const timer=setTimeout(()=>server.kill("SIGKILL"),10000);
    try{await closed;}finally{clearTimeout(timer);}
  }
  rmSync(dir,{recursive:true,force:true});
}
