import assert from "node:assert/strict";
import {test} from "node:test";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {diagnose} from "../scripts/check-integration-config.ts";
import {invoiceConnectorRoute} from "../src/integrations/invoice-connector.ts";
import {telegramLinkRoute} from "../src/integrations/telegram-link.ts";
import type {Database} from "../src/database.ts";

const cli=fileURLToPath(new URL("../scripts/check-integration-config.ts",import.meta.url));
const marker="ValueNeverEcho42";
const scope={connectionId:marker,familyId:"family",bookId:"demo",legalEntityId:"demo",
  assignmentId:"demo",issuerTaxId:marker,establishment:"001",pointOfSale:"001",currency:"USD"};
const telegram={TELEGRAM_ENABLED:"true",TELEGRAM_BOT_USERNAME:marker+"Bot",TELEGRAM_WEBHOOK_SECRET:marker.repeat(2)};
const invoice={INVOICE_CONNECTOR_ENABLED:"true",INVOICE_CONNECTOR_SECRET:"ab35".repeat(16),INVOICE_CONNECTOR_SCOPE:JSON.stringify(scope)};
const raw=JSON.stringify({...telegram,...invoice});
const check=(env:object,target="")=>diagnose(JSON.stringify(env),target).exit;

test("off by default, incomplete staging, independent flags and explicit activation expectations",()=>{
  assert.equal(check({}),0);
  assert.equal(check({},"all"),1);
  assert.equal(check({...telegram,TELEGRAM_ENABLED:"false"}),0);
  assert.equal(check({...telegram,TELEGRAM_ENABLED:"false",TELEGRAM_COMMANDS_ENABLED:"true"}),1);
  assert.equal(check({TELEGRAM_BOT_USERNAME:marker+"Bot"}),1);
  assert.equal(check({INVOICE_CONNECTOR_SECRET:invoice.INVOICE_CONNECTOR_SECRET}),1);
  assert.equal(check({INVOICE_CONNECTOR_ENABLED:"TRUE"}),1);
  assert.equal(check({TELEGRAM_ENABLED:true}),2);
  assert.equal(check(telegram,"telegram"),0);
  assert.equal(check(telegram,"commands"),1);
  assert.equal(check(invoice,"invoices"),0);
  assert.equal(check({...telegram,...invoice,TELEGRAM_COMMANDS_ENABLED:"true"},"all"),0);
  assert.equal(check({...telegram,...invoice,TELEGRAM_WEBHOOK_SECRET:invoice.INVOICE_CONNECTOR_SECRET}),1);
});

test("connector requires exact keys, strings and no duplicate keys in outer or embedded objects",()=>{
  for(const field of Object.keys(scope)){
    const nested={...scope,[field]:undefined};
    const result=diagnose(JSON.stringify({...invoice,INVOICE_CONNECTOR_SCOPE:JSON.stringify(nested)}));
    assert.equal(result.exit,1);
    assert.ok(result.lines.some(line=>line.includes("INVOICE_CONNECTOR_SCOPE."+field)));
  }
  for(const nested of [JSON.stringify({...scope,[marker]:marker}),JSON.stringify({...scope,pointOfSale:123}),
    '{"bookId":"duplicate",'+invoice.INVOICE_CONNECTOR_SCOPE.slice(1)," ".repeat(4096)+invoice.INVOICE_CONNECTOR_SCOPE]){
    assert.equal(check({...invoice,INVOICE_CONNECTOR_SCOPE:nested}),1);
  }
  assert.equal(diagnose('{"TELEGRAM_ENABLED":"false","TELEGRAM_\\u0045NABLED":"true"}').exit,2);
  assert.equal(diagnose('{"__proto__":"x"}').exit,2);
});

// No network request is made. Missing HTTP signature/header intentionally
// terminates inside the real webhook handlers before touching any database.
const unavailable=new Proxy({} as Database,{get(){throw Error("Unexpected database operation");}});
test("Telegram preflight agrees with in-memory webhook configuration gates",async()=>{
  for(const candidate of [telegram,{...telegram,TELEGRAM_BOT_USERNAME:"AbBot"},{...telegram,TELEGRAM_BOT_USERNAME:"Abot"},
    {...telegram,TELEGRAM_BOT_USERNAME:"A".repeat(30)+"bot"},{...telegram,TELEGRAM_BOT_USERNAME:"@"+marker+"Bot"},
    ...[31,32,256,257].map(n=>({...telegram,TELEGRAM_WEBHOOK_SECRET:"T".repeat(n)})),
    {...telegram,TELEGRAM_WEBHOOK_SECRET:marker.repeat(2)+"+"}]){
    const response=await telegramLinkRoute(new Request("https://local.invalid/api/v1/telegram/webhook",{method:"POST"}),
      unavailable,new Headers(),candidate);
    assert.equal(response?.status,check(candidate,"telegram")===0?403:503);
  }
});

test("invoice preflight agrees with in-memory connector configuration gates",async()=>{
  const cases=[{currency:"USD"},{currency:"MXN"},{currency:"usd"},{currency:"BAD"},{pointOfSale:"-01"},
    {issuerTaxId:"Invalid Id"},{familyId:"a".repeat(129)},{connectionId:"a".repeat(128)},
    {establishment:"A".repeat(33)},{bookId:""}, {assignmentId:"???"}];
  for(const candidate of [invoice,...cases.map(edit=>({...invoice,INVOICE_CONNECTOR_SCOPE:JSON.stringify({...scope,...edit})})),
    {...invoice,INVOICE_CONNECTOR_SECRET:"a".repeat(63)},{...invoice,INVOICE_CONNECTOR_SECRET:"z".repeat(64)}]){
    const response=await invoiceConnectorRoute(new Request("https://local.invalid/api/v1/integrations/invoices/v1",{method:"POST"}),
      unavailable,new Headers(),candidate);
    assert.equal(response?.status,check(candidate,"invoices")===0?401:404);
  }
});

test("CLI ignores environment and never prints input, unknown arguments, keys, tokens or parser exceptions",()=>{
  function run(input:string|Buffer,status:number,args=["--stdin"]){
    const processResult=spawnSync(process.execPath,[cli,...args],{input,encoding:"utf8",timeout:10000,
      env:{TELEGRAM_ENABLED:"true",INVOICE_CONNECTOR_ENABLED:"true",TELEGRAM_WEBHOOK_SECRET:marker}});
    assert.equal(processResult.status,status);
    const output=processResult.stdout+processResult.stderr;
    assert.doesNotMatch(output,/ValueNeverEcho42|ab35ab35|SyntaxError|TypeError|https?:\/\//);
    return output;
  }
  assert.match(run("{}",0),/Telegram · apagado/);
  assert.match(run("",0,["--demo","--expect","all"]),/Webhooks simulados · verificación correcta/);
  assert.doesNotMatch(run(raw,0),/Webhooks simulados/);
  run(raw,1,["--stdin","--expect","commands"]);
  run('{"'+marker+'":'+marker,2);
  run(JSON.stringify({[marker]:marker}),2);
  run(JSON.stringify({...invoice,INVOICE_CONNECTOR_SCOPE:marker}),1);
  run(marker.repeat(2048),2);
  run(Buffer.from([255,254,253]),2);
  run("",2,[marker]);
});
