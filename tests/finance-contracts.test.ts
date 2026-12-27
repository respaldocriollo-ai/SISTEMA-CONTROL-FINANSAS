import assert from "node:assert/strict";
import {test} from "node:test";
import {fixture} from "./planning-fixture.ts";

const route="finance/contracts";
const loan={kind:"borrowed",name:"Equipos",counterparty:"Banco",currency:"USD",startDate:"2024-02-29",limitMinor:"100000"};
const card={...loan,kind:"card",name:"Tarjeta del local",cutDay:1,dueDay:31,last4:"0123"};
const archive={revision:1,archived:true,currency:"USD",reason:"Finalizó el acuerdo"};

test("financing contract terms require manager access and cannot publish financial postings",async()=>{
  const {sql,call}=await fixture();
  try {
    sql.exec("INSERT INTO cashier_grants VALUES ('g','home','one','c','a',1,NULL)");
    assert.equal((await call(route,"GET",undefined,"c")).status,404);
    assert.equal((await call(route,"GET",undefined,"x")).status,401);
    assert.equal((await call(route,"POST",loan,"b")).status,404);
    assert.equal((await call(route,"POST",loan,"a","k","one","https://other.test")).status,403);
    assert.equal((await call(route,"POST",loan,"a","")).status,400);
    assert.equal((await call(route,"DELETE")).status,405);
    for (const invalid of [{kind:"credit_card"},{name:" "},{name:"x".repeat(81)},{currency:"EUR"},
        {counterparty:"x".repeat(101)},{name:"1234-1234 1234 1234"},{counterparty:"1234.1234.1234.1234"},
        {name:"４４４４４４４４４４４４４４４４"},{limitMinor:1},{limitMinor:"01"},{limitMinor:"1000000000001"},
        {limitMinor:"0"},{limitMinor:"1.00"},{limitMinor:"-12"},{startDate:"2025-02-29"},{startDate:"2025-1-1"},
        {last4:"0123"},{cutDay:4},{dueDay:4},{kind:"card"},{accountId:"cash"},{balanceMinor:"1"}]) {
      assert.equal((await call(route,"POST",{...loan,...invalid})).status,400,JSON.stringify(invalid));
    }
    for (const invalid of [{cutDay:0},{dueDay:32},{cutDay:"1"},{last4:1234},{last4:"11111"},
        {cardNumber:"1234123412341234"},{pin:"1234"},{cvv:"123"}]) {
      assert.equal((await call(route,"POST",{...card,...invalid})).status,400);
    }
    assert.equal((await call(route,"POST",{...loan,startDate:"2999-01-01"})).status,422);
    const create=await call(route,"POST",loan);
    assert.equal(create.status,201);
    const path=route+"/"+create.body.id;
    assert.equal((await call(path,"GET",undefined,"b")).body.contract.limitMinor,"100000");
    assert.equal((await call(path,"GET",undefined,"b","k","two")).status,404);
    assert.equal((await call(path,"PATCH",archive,"b")).status,404);
    assert.equal((await call(path,"PATCH",archive,"a","other","two")).status,404);
    assert.equal((await call(path,"PATCH",archive,"a","other","one","https://other.test")).status,403);
    sql.exec("UPDATE family_memberships SET role='administrator' WHERE user_id='b'");
    assert.equal((await call(route,"POST",card,"b")).status,201);
    assert.equal((await call(route,"POST",{...loan,kind:"lent"},"a","other")).status,201);
    assert.equal((await call(route,"POST",{...card,last4:undefined},"b","other")).status,201);
    assert.equal((await call(path,"PATCH",archive,"b","archive")).status,200);
    const rows=(await call(route+"?status=all")).body.contracts;
    assert.equal(rows.length,4);
    assert.equal(rows.find((r:{last4:string})=>r.last4)?.last4,"0123");
    assert.equal((await call(route)).body.contracts.length,3);
    const archived=(await call(route+"?status=archived")).body.contracts[0];
    assert.equal(archived.archivedReason,archive.reason);
    assert.ok(archived.archivedAt>=archived.createdAt);
    assert.equal(archived.revision,2);
    assert.equal(archived.fingerprint,undefined);
    const history=sql.prepare("SELECT actor_id,action FROM finance_contract_history WHERE contract_id=? ORDER BY revision").all(create.body.id);
    assert.deepEqual(history.map(r=>[r.actor_id,r.action]),[["a","create"],["b","archive"]]);
    for (const table of ["journal_entries","journal_postings","obligations","finance_schedule_details"]) {
      assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM "+table).get()?.n,0);
    }
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM ledger_accounts").get()?.n,2);
    assert.deepEqual(sql.prepare("PRAGMA foreign_key_check").all(),[]);
    sql.exec("UPDATE family_memberships SET revoked_at=2 WHERE user_id='b'");
    assert.equal((await call(route,"GET",undefined,"b")).status,404);
    assert.equal((await call(route,"POST",card,"b")).status,404);
    sql.exec("UPDATE books SET archived_at='2025-01-01' WHERE family_id='home' AND id='one'");
    assert.equal((await call(route)).status,404);
  } finally {sql.close();}
});

test("contract retries remain exact across archives, enforce scope and reject competing changes",async()=>{
  const {sql,call}=await fixture();
  try {
    const [first,retry]=await Promise.all([call(route,"POST",loan),call(route,"POST",loan)]);
    assert.equal(first.status,201);
    assert.deepEqual(first,retry);
    assert.equal((await call(route,"POST",card)).body.code,"IDEMPOTENCY_CONFLICT");
    assert.equal((await call(route,"POST",card,"a","k1","two")).status,201);
    const path=route+"/"+first.body.id;
    for (const invalid of [{reason:""},{reason:"x".repeat(181)},{reason:"1234567812345678"},{revision:"1"},
        {revision:0},{archived:false},{currency:"MXN"},{name:"Retiro"}]) {
      assert.equal((await call(path,"PATCH",{...archive,...invalid},"a","close")).status,400);
    }
    assert.equal((await call(path,"PATCH",archive)).body.code,"IDEMPOTENCY_CONFLICT");
    assert.equal((await call(path,"PATCH",{...archive,revision:2},"a","close")).status,409);
    const results=await Promise.all(["left","right"].map(k=>call(path,"PATCH",archive,"a",k)));
    assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
    const winner=results[0].status===200?"left":"right";
    assert.deepEqual(await call(path,"PATCH",archive,"a",winner),{status:200,body:{id:first.body.id,revision:2}});
    assert.equal((await call(path,"PATCH",{...archive,reason:"Otro motivo"},"a",winner)).body.code,"IDEMPOTENCY_CONFLICT");
    assert.deepEqual(await call(route,"POST",loan),first);
    assert.equal(sql.prepare("SELECT COUNT(*) AS n FROM finance_contract_history WHERE book_id='one'").get()?.n,2);
    for (const table of ["finance_contracts","finance_contract_history"]) {
      assert.throws(()=>sql.exec("UPDATE "+table+" SET actor_id='c'"),/IMMUTABLE_FINANCE_CONTRACT/);
      assert.throws(()=>sql.exec("DELETE FROM "+table),/IMMUTABLE_FINANCE_CONTRACT/);
    }
    sql.exec(`CREATE TRIGGER reject_finance_audit BEFORE INSERT ON finance_contract_history
      BEGIN SELECT RAISE(ABORT,'SIMULATED_FAILURE'); END`);
    await assert.rejects(call(route,"POST",card,"a","retry"),/SIMULATED_FAILURE/);
    assert.equal((await call(route+"?status=all")).body.contracts.length,1);
  } finally {sql.close();}
});

test("contracts paginate deterministically and preserve integer units across currencies",async()=>{
  const {sql,call}=await fixture();
  try {
    assert.equal((await call(route+"?status=closed")).status,400);
    assert.equal((await call(route+"?offset=-1")).status,400);
    for (const currency of ["JPY","KWD","CLF"]) {
      sql.prepare("INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES('home',?,'project',?,?,'UTC')")
        .run(currency,currency,currency);
      const create=await call(route,"POST",{...loan,currency,limitMinor:"1000000000000"},"a",currency,currency);
      assert.equal(create.status,201);
      const detail=await call(route+"/"+create.body.id,"GET",undefined,"a","k",currency);
      assert.equal(detail.body.contract.limitMinor,"1000000000000");
      assert.equal(detail.body.currency,currency);
    }
    for (let i=0;i<51;i++) assert.equal((await call(route,"POST",card,"a","key"+i)).status,201);
    const first=(await call(route)).body;
    assert.equal(first.nextOffset,50);
    const last=(await call(route+"?offset=50")).body;
    assert.equal(last.nextOffset,null);
    assert.equal(new Set([...first.contracts,...last.contracts].map(row=>row.id)).size,51);
  } finally {sql.close();}
});
