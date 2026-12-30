// Disposable D1 + workerd. No developer .dev.vars, seed, pilot config, cookies or Telegram requests.
import assert from "node:assert/strict";
import {randomBytes,createHash} from "node:crypto";
import {cpSync,mkdtempSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {spawn,spawnSync} from "node:child_process";
import {createServer} from "node:net";
import {once} from "node:events";
import {setTimeout as wait} from "node:timers/promises";

const root=fileURLToPath(new URL("../",import.meta.url));
const dir=mkdtempSync(join(tmpdir(),"finansas-telegram-"));
const session=randomBytes(32).toString("hex");
const cashierSession=randomBytes(32).toString("hex");
const secret=randomBytes(32).toString("hex");
const wrangler=join(root,"node_modules/wrangler/bin/wrangler.js");
const env={PATH:process.env.PATH,HOME:dir,XDG_CONFIG_HOME:dir,WRANGLER_SEND_METRICS:"false",CI:"true",
  WRANGLER_DISABLE_CONFIG_REDIRECT:"true",WRANGLER_DISABLE_DEV_REGISTRY:"true",WRANGLER_LOG:"error",
  HTTP_PROXY:"http://127.0.0.1:1",HTTPS_PROXY:"http://127.0.0.1:1",NO_PROXY:"127.0.0.1,localhost,::1"};
let server;
try {
  for(const name of ["src","shared","public","migrations","node_modules/@noble/hashes"]) cpSync(join(root,name),join(dir,name),{recursive:true});
  const write=(name,data)=>writeFileSync(join(dir,name),data,{mode:0o600});
  write("entry.ts",`globalThis.fetch=async()=>{throw new Error("Outbound fetch disabled in local test")};
    export {default,PasswordExecutor} from "./src/worker.ts";`);
  write("wrangler.json",JSON.stringify({name:"finansas-telegram-local",main:"entry.ts",
    compatibility_date:"2025-04-01",compatibility_flags:["nodejs_compat"],
    durable_objects:{bindings:[{name:"PASSWORD_EXECUTOR",class_name:"PasswordExecutor"}]},
    migrations:[{tag:"v1",new_sqlite_classes:["PasswordExecutor"]}],
    d1_databases:[{binding:"DB",database_name:"telegram-local",database_id:"00000000-0000-0000-0000-000000000000"}]}));
  write(".dev.vars",["TELEGRAM_ENABLED=true","TELEGRAM_COMMANDS_ENABLED=true","TELEGRAM_BOT_USERNAME=LocalTestBot",
    "TELEGRAM_WEBHOOK_SECRET="+secret].join("\n"));
  const now=Date.now();
  write("migrations/9999_synthetic.sql",`
    INSERT INTO families VALUES ('home','Synthetic');
    INSERT INTO users VALUES ('a','TestOwner','unused',NULL);
    INSERT INTO users VALUES ('c','TestCashier','unused',NULL);
    INSERT INTO family_memberships VALUES ('home','a','owner',NULL);
    INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES
      ('home','one','project','Local shop','USD','UTC'),('home','two','project','Hidden shop','USD','UTC');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','cash','Money','cash'),('home','one','expense','Goods','expense'),('home','one','visits','Consultas','income');
    INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
      ('home','one','cash2','Second desk','cash'),('home','one','private','Hidden desk','cash');
    INSERT INTO cashier_grants VALUES('desk','home','one','c','a',1,NULL);
    INSERT INTO cashier_accounts VALUES('desk','home','one','cash'),('desk','home','one','cash2'),('desk','home','one','expense'),('desk','home','one','visits');
    INSERT INTO sessions(token_hash,user_id,created_at,expires_at)
      VALUES ('${createHash("sha256").update(cashierSession).digest("hex")}','c',${now},${now+300000});
    INSERT INTO sessions(token_hash,user_id,created_at,expires_at)
      VALUES ('${createHash("sha256").update(session).digest("hex")}','a',${now},${now+300000});
  `);
  const migration=spawnSync(process.execPath,[wrangler,"d1","migrations","apply","DB","--local"],{
    cwd:dir,env,timeout:180000,encoding:"utf8"});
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
  const send=(path,options={})=>fetch(origin+"/api/v1/"+path,{...options,redirect:"error",signal:AbortSignal.timeout(8000)});
  for(let n=0;n<=100;n++){
    if(server.exitCode!==null || n===100) throw new Error("No se inició Wrangler local");
    if((await send("health",{signal:AbortSignal.timeout(500)}).catch(()=>null))?.ok) break;
    await wait(250);
  }
  async function request(path,method,body,headers,status=200){
    const response=await send(path,{method,body:JSON.stringify(body),headers:{"content-type":"application/json",...headers}});
    assert.equal(response.status,status,method+" "+path+" HTTP "+response.status);
    assert.equal(response.headers.get("cache-control"),"no-store");
    return response.json();
  }
  const web=(path,method="GET",body,status)=>request(path,method,body,{origin,cookie:"__Host-finansas_session="+session},status);
  const hook=(id,text,key=secret,status=200,chat=123456)=>request("telegram/webhook","POST",{
    update_id:id,message:{message_id:id,text,date:Math.floor(Date.now()/1000),chat:{id:chat,type:"private"},from:{id:chat,is_bot:false}},
  },{"x-telegram-bot-api-secret-token":key},status);
  const link="telegram/link",permissions="books/one/telegram?familyId=home";
  const pending=await web(link,"POST",{language:"es"},201);
  const token=new URL(pending.url).searchParams.get("start");
  assert.ok(token && /^[a-f0-9]{64}$/.test(token));
  await hook(1,"/start "+token,"invalid",403);
  const challenge=await hook(2,"/start "+token);
  assert.equal(challenge.protect_content,true);
  assert.equal(challenge.reply_markup.keyboard[0][0].text,"Menú");
  const code=challenge.text.match(/\b\d{8}\b/)?.[0];
  assert.ok(code);
  assert.equal((await web(link+"/confirm","POST",{id:pending.id,code})).status,"linked");
  // Telegram dates have whole-second precision. Only messages provably after linking qualify.
  await wait(1010-Date.now()%1000);
  const enable=async enabled=>{
    const {linkId,revision}=await web(permissions);
    await web(permissions,"PUT",{linkId,revision,alias:"tienda",expense:enabled,report:enabled,income:enabled});
  };
  assert.doesNotMatch((await hook(3,"/proyectos")).text??"",/Local shop/);
  await enable(true);
  const projects=await hook(4,"/proyectos");
  assert.match(projects.text,/Local shop/);
  assert.doesNotMatch(projects.text,/Hidden shop/);
  const cash=(await hook(5,"/cuentas tienda")).text.match(/([a-z0-9_-]+) · Money/)?.[1];
  const category=(await hook(6,"/rubros tienda")).text.match(/([a-z0-9_-]+) · Goods/)?.[1];
  assert.ok(cash && category);
  const draft="/gasto tienda "+cash+" "+category+" 5,25 transferencia papel";
  const day=new Date().toISOString().slice(0,10);
  const total=async()=> (await web("books/one/summary?familyId=home&from="+day+"&to="+day)).expenseMinor;
  assert.match((await hook(7,draft)).text,/confirmar 7/);
  assert.equal(await total(),"0");
  assert.equal((await hook(8,"/confirmar 7")).text,"Gasto registrado.");
  assert.deepEqual(await hook(8,"/confirmar 7"),{ok:true});
  assert.equal(await total(),"525");
  const summary=await hook(9,"/resumen tienda hoy");
  assert.match(summary.text,/5,25/);
  assert.doesNotMatch(summary.text,/papel/);
  assert.equal(summary.protect_content,true);
  assert.deepEqual(await hook(10,"/resumen tienda hoy",secret,200,654321),{ok:true});
  assert.match((await hook(11,draft)).text,/confirmar 11/);
  await enable(false);
  await hook(12,"/confirmar 11");
  assert.doesNotMatch((await hook(13,"/resumen tienda hoy")).text??"",/5,25/);
  await enable(true);
  const payments=await hook(14,"/pagos tienda "+cash+" hoy");
  assert.match(payments.text,/Transferencia.*5,25 USD/);
  assert.doesNotMatch(payments.text,/papel|Money|Goods/);
  assert.equal(payments.protect_content,true);
  const greeting=await hook(15,"Hola");
  assert.match(greeting.text,/Hola/);
  assert.ok(greeting.reply_markup.keyboard.flat().some(b=>b.text==="Ver resumen"));
  const requestSummary=await hook(16,"Q quiero que me ayudes con un resumen de los gastos ingresados hasta el momento");
  const periods=requestSummary.reply_markup.keyboard.flat().map(b=>b.text);
  assert.deepEqual(periods,["Hoy","Esta semana","Este mes","Ayer","Semana pasada","Mes pasado","Menú"]);
  assert.match((await hook(17,periods[0])).text,/5,25 USD/);
  assert.match((await hook(18,"Tengo otra pregunta")).text,/ayuda/);
  assert.equal(await total(),"525");
  // A delegated cashier has two authorized desks in the same project. The owner's
  // third desk and report rights must not carry over to that independent chat.
  const cashier=(path,method="GET",body,status)=>request(path,method,body,
    {origin,cookie:"__Host-finansas_session="+cashierSession},status);
  const chat=(id,text)=>hook(id,text,secret,200,987654);
  const invitation=await cashier(link,"POST",{language:"es"},201);
  const start=new URL(invitation.url).searchParams.get("start");
  const occupied=await hook(19,"/start "+start);
  assert.match(occupied.text,/Desvincular Telegram/);
  assert.doesNotMatch(occupied.text,/\d{8}|https?:|Local shop/);
  assert.equal(occupied.protect_content,true);
  const proof=await chat(101,"/start "+start);
  const pin=proof.text.match(/\b\d{8}\b/)?.[0];
  assert.ok(pin);
  assert.equal((await cashier(link+"/confirm","POST",{id:invitation.id,code:pin})).status,"linked");
  const {linkId,revision}=await cashier(permissions);
  await cashier(permissions,"PUT",{linkId,revision,alias:"puesto",expense:true,report:false,income:true,shift:true});
  await wait(1010-Date.now()%1000);
  const list=(await chat(102,"/cuentas puesto")).text;
  assert.doesNotMatch(list,/Hidden desk/);
  const first=list.match(/([a-z0-9_-]+) · Money/)?.[1];
  const second=list.match(/([a-z0-9_-]+) · Second desk/)?.[1];
  const goods=(await chat(103,"/rubros puesto")).text.match(/([a-z0-9_-]+) · Goods/)?.[1];
  assert.ok(first && second && goods && first!==second);
  const spend="/gasto puesto "+second+" "+goods+" 9,50 efectivo";
  const preview=await chat(104,spend);
  assert.equal(preview.protect_content,true);
  for(const expected of ["puesto · Local shop",second+" · Second desk",goods+" · Goods","9,50 USD","Efectivo","/confirmar 104 "+second]){
    assert.ok(preview.text.includes(expected),"Falta en la vista previa: "+expected);
  }
  assert.deepEqual(await chat(104,spend),{ok:true});
  assert.match((await chat(105,"/confirmar 104")).text,/No se registró/);
  assert.match((await chat(106,"/confirmar 104 "+first)).text,/No se registró/);
  assert.equal(await total(),"525");
  const confirmation="/confirmar 104 "+second;
  assert.equal((await chat(107,confirmation)).text,"Gasto registrado.");
  assert.deepEqual(await chat(107,confirmation),{ok:true});
  await chat(108,confirmation);
  assert.equal(await total(),"1475");
  assert.match((await chat(109,"/pagos puesto "+second+" hoy")).text,/no disponible/);
  const breakdown=await hook(20,"/pagos tienda "+second+" hoy");
  assert.match(breakdown.text,/Efectivo.*9,50 USD/);
  assert.doesNotMatch(breakdown.text,/5,25/);
  assert.doesNotMatch((await hook(21,"/pagos tienda "+cash+" hoy")).text,/9,50/);
  // Local wall time only. No telemetry or timing in the deployed bot.
  const measure=async (name,id,text)=>{
    const begin=performance.now();
    const result=await chat(id,text);
    console.log(name,Math.round(performance.now()-begin),"ms");
    return result;
  };
  const categories=await measure("Rubros",110,"/atencion puesto "+second);
  const selected=categories.reply_markup.keyboard[0][0].text;
  assert.match(categories.text,/Consultas/);
  await measure("Selección",111,selected);
  const visit=await measure("Borrador",112,"35 efectivo 15 transferencia 20");
  const commit=visit.reply_markup.keyboard[0][0].text;
  assert.equal(commit,"Confirmar · 112");
  const receipt=await measure("Confirmación",113,commit);
  assert.equal(receipt.text,"Ingreso registrado.");
  assert.deepEqual(await measure("Reintento",113,commit),{ok:true});
  const again=await chat(114,receipt.reply_markup.keyboard[0][0].text);
  assert.match(again.text,/Second desk/);
  assert.ok(again.reply_markup.keyboard.flat().some(b=>b.text==="Depósito"));
  const shift=await measure("Turno",115,"/turno puesto "+second);
  assert.match(shift.text,/vigentes · 1/);
  assert.match(shift.text,/Cambio en efectivo · 5,50 USD/);
  assert.doesNotMatch(shift.text,/5,25 USD/);
  const tap=async(id,result,find)=>{
    const key=result.reply_markup.keyboard.flat().find(b=>find.test(b.text));
    assert.ok(key,String(find));
    return chat(id,key.text);
  };
  const drawer=await chat(196,"Guía de caja");
  const open=await tap(197,drawer,/Abrir caja/);
  assert.match(open.text,/cuenta|Cuenta/);
  assert.match((await tap(198,open,/Cerrar caja/)).text,/Sincroniza/);
  assert.match((await chat(199,"Conté 325 y dejo 40")).text,/285,00 USD/);
  const sale=await chat(200,"Buenas, estoy haciendo una venta");
  const boxes=await tap(201,sale,/Local shop/);
  const items=await tap(202,boxes,/Second desk/);
  const methods=await tap(203,items,/Consultas/);
  assert.match((await tap(204,methods,/Transferencia/)).text,/importe/);
  const previewSale=await chat(205,"12,50");
  assert.match(previewSale.text,/Transferencia · 12,50 USD/);
  assert.match((await tap(206,previewSale,/Cancelar/)).text,/descartado/);
  assert.match((await chat(207,spend)).text,/confirmar 207/);
  assert.equal((await web("books/one/cashiers/desk?familyId=home","DELETE")).status,"revoked");
  await chat(208,"/confirmar 207 "+second);
  assert.deepEqual(await chat(208,"/confirmar 207 "+second),{ok:true});
  assert.doesNotMatch((await chat(209,"/cuentas puesto")).text??"",/Second desk|Money/);
  assert.equal(await total(),"1475");

  const report=await hook(22,"/resumen tienda hoy");
  assert.equal(report.reply_markup.keyboard[0][0].text,"Ver desglose");
  const incomeDetail=await hook(23,"ver desglose");
  assert.match(incomeDetail.text,/Consultas · 35,00 USD/);
  assert.doesNotMatch(incomeDetail.text,/papel|Second desk|Hidden shop/);
  assert.equal(incomeDetail.protect_content,true);
  assert.match((await hook(24,"¿De qué eran los ingresos del día de hoy de la cuenta de tienda?")).text,/Consultas · 35,00 USD/);
  assert.match((await hook(25,"Registrados hoy")).text,/espacio/);
  assert.match((await hook(26,"Local shop")).text,/Consultas · 35,00 USD/);
  assert.match((await hook(27,"Ingresos registrados el "+day+" en tienda")).text,/Consultas · 35,00 USD/);
  const types=await hook(28,"📊 Gráficas");
  const chartButton=types.reply_markup.keyboard.flat().find(b=>b.text==="Ingresos por rubro este mes");
  assert.ok(chartButton);
  const chart=await hook(29,chartButton.text);
  assert.match(chart.text,/Consultas · 35,00 USD/);
  assert.match(chart.text,/██████████  100 %/);
  assert.match((await hook(30,draft)).text,/confirmar 30/);
  assert.equal((await web(link,"DELETE",{id:pending.id})).status,"unlinked");
  assert.deepEqual(await hook(31,"/confirmar 30"),{ok:true});
  assert.deepEqual(await hook(32,"/resumen tienda hoy"),{ok:true});
  assert.equal(await total(),"1475");
  console.log("Telegram local OK · saludo, resumen guiado, gráficas, desglose por fecha, texto libre, vínculo, permisos, gasto confirmado una sola vez, resumen, dos cajas por alias, reintentos, retirada de asistente y desvinculación");
} finally {
  if(server && server.exitCode===null && !server.signalCode){
    const closed=once(server,"exit");
    server.kill("SIGINT");
    const timer=setTimeout(()=>server.kill("SIGKILL"),10000);
    try{await closed;}finally{clearTimeout(timer);}
  }
  rmSync(dir,{recursive:true,force:true});
}
