// In-process Worker, synthetic owner session, disposable SQLite only.
import assert from "node:assert/strict";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import worker from "../src/worker.ts";
import {runJournalRace} from "./pilot-journal-race.mjs";

assert.equal(process.argv.length,2,"Usage: node scripts/bench-journal-writes.mjs");
const {sql}=await fixture();
try {
  const DB=adapter(sql);
  const origin="https://local.invalid";
  const path=(resource,extra="")=>origin+"/api/v1/books/one/"+resource+"?familyId=home"+extra;
  const plans=[["Caja QA","cash"],["Actividad QA","income"]];
  const uuid=id=>typeof id==="string" && /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id);
  const total=()=>sql.prepare("SELECT total_changes() AS n").get().n;
  let wave;
  // Observer callbacks record operations in JS only. No extra SQL writes.
  sql.function("observe_write",(table,operation)=>{
    if(wave){
      const counts=wave.tables[table]??={};
      counts[operation]=(counts[operation]??0)+1;
    }
    return null;
  });
  const tables=sql.prepare("SELECT name FROM main.sqlite_schema WHERE type='table' AND name NOT GLOB 'sqlite_*' ORDER BY name").all();
  for(const {name} of tables){
    assert.match(name,/^[a-zA-Z0-9_]+$/);
    for(const op of ["insert","update","delete"]){
      sql.exec(`CREATE TEMP TRIGGER observe_${op}_${name} AFTER ${op} ON main."${name}"
        BEGIN SELECT observe_write('${name}','${op}'); END`);
    }
  }
  const receipts=new Map();
  const results=[];
  async function api(label,url,{body,key}={}){
    assert.equal(new URL(url).origin,origin);
    const headers={origin,"content-type":"application/json",cookie:"__Host-finansas_session="+"a".repeat(64)};
    if(key){
      headers["idempotency-key"]="qa-finance-v1-"+key;
      wave??={key,start:total(),tables:{},requests:0,completed:0};
      assert.equal(wave.key,key);
      wave.requests++;
    }else assert.equal(wave,undefined);
    const res=await worker.fetch(new Request(url,{method:body?"POST":"GET",headers,body:JSON.stringify(body)}),{DB});
    assert.equal(res.status,body?201:200,label);
    const parsed=await res.json();
    if(key){
      if(receipts.has(key))assert.equal(receipts.get(key),parsed.entry.id);
      else receipts.set(key,parsed.entry.id);
      // The three promises overlap. Measure the whole group, never attribute
      // shared connection counters to a single response based on return order.
      if(++wave.completed===3){
        const {start,requests,tables}=wave;
        assert.equal(requests,3);
        const changes=total()-start;
        const observed=Object.values(tables).flatMap(Object.values).reduce((a,b)=>a+b,0);
        assert.equal(changes,observed,"unattributed SQLite operations");
        const replay=results.length>=2;
        if(replay)assert.equal(changes,0,"replay wrote to the database");
        else assert.deepEqual(tables,{journal_entries:{insert:1},journal_payments:{insert:2},
          journal_notifications:{insert:1}},"unexpected amplification for historical split");
        results.push({key,replay,requests,changes,tables});
        wave=undefined;
      }
    }
    return parsed;
  }
  for(let pass=0;pass<2;pass++){
    const accounts=await api("accounts",path("accounts"));
    await runJournalRace({api,path,plans,accounts,check:assert.ok,uuid,local:true});
    assert.equal(wave,undefined);
    assert.equal(results.length,(pass+1)*2);
  }
  assert.equal(receipts.size,2);
  assert.equal(sql.prepare("SELECT count(*) AS n FROM journal_entries").get().n,2);
  console.log(JSON.stringify({sqlite:sql.prepare("SELECT sqlite_version() AS v").get().v,
    unit:"SQLite logical row changes per wave, excluding indexes",results},null,2));
} finally {sql.close();}
