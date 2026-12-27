// Reproducible local benchmark. No HTTP server, real accounts, disk database or Cloudflare.
import assert from "node:assert/strict";
import {fixture,adapter} from "../tests/planning-fixture.ts";
import {invoiceInboxRoute} from "../src/integrations/invoice-inbox.ts";
import {invoicePortfolioRoute,invoicePortfolioSql} from "../src/integrations/invoice-portfolio.ts";

const rounds=Number(process.env.FINANSAS_BENCH_ROUNDS??5);
assert.ok(Number.isInteger(rounds)&&rounds>=1&&rounds<=100);
const {sql}=await fixture();
const db=adapter(sql);
const source={establishment:"001",pointOfSale:"002"};
const origin="https://local.test";
const cookie=user=>"__Host-finansas_session="+user.repeat(64);
const dates=["2024-01-01","2024-02-01","2024-03-01","2024-03-02"];
const bytes=value=>Buffer.byteLength(JSON.stringify(value));
const metrics={};
const invoiceId=n=>"inv-"+String(n).padStart(3,"0");
function events(n,foreign){
  const base={...source,currency:"USD",issuerTaxId:"TEST-001",invoiceId:invoiceId(n)};
  const event=version=>({...base,version,eventId:"e-"+n+"-"+version,date:dates[version-1]});
  const paymentId="payment-"+n;
  const refund=foreign?"100":n%2?"500":"1000";
  return [
    {...event(1),kind:"issued",number:(foreign?"FOREIGN-":"LOCAL-")+n,dueDate:n%2?"2024-02-01":"2024-01-31",
      baseMinor:"9000",taxMinor:"1000",amountMinor:"10000"},
    {...event(2),kind:"paid",paymentId,amountMinor:"7500",lines:[
      {method:"cash",amountMinor:"2500"},{method:"transfer",amountMinor:"5000"}]},
    {...event(3),kind:"credit",creditId:"credit-"+n,baseMinor:"3000",taxMinor:"500",amountMinor:"3500"},
    {...event(4),kind:"refunded",paymentId,refundId:"refund-"+n,amountMinor:refund,lines:[{method:"cash",amountMinor:refund}]}
  ];
}
async function seed(family,count){
  const foreign=family==="away";
  for(let start=0;start<count;start+=5){
    const batch=Array.from({length:Math.min(5,count-start)},(_,i)=>events(start+i,foreign)).flat().reverse();
    let previewHash;
    for(const suffix of ["/preview",""]){
      const req=new Request(origin+"/api/v1/books/one/invoice-inbox"+suffix+"?familyId="+family,{
        method:"POST",headers:{origin,cookie:cookie(foreign?"c":"a"),"content-type":"application/json","idempotency-key":"batch-"+start},
        body:JSON.stringify({...source,events:batch,previewHash})});
      const res=await invoiceInboxRoute(req,db,new Headers());
      assert.equal(res.status,suffix?200:201);
      const data=await res.json();
      assert.equal(data.accepted,batch.length);
      previewHash=data.previewHash;
    }
  }
}

// Count all rows returned by SQLite, even if a caller consumes only the first.
async function query({family="home",user="a",book="one",cutoff=3,filter="all",offset=0,full=true,status=200}={}){
  const params=new URLSearchParams({familyId:family,asOf:dates[cutoff],state:filter,offset:String(offset)});
  if(full)params.set("export","1");
  const req=new Request(origin+"/api/v1/books/"+book+"/invoice-portfolio?"+params,{headers:{cookie:cookie(user)}});
  let rows,calls=0;
  const measured={prepare(text){
    calls++;
    assert.equal(text,invoicePortfolioSql);
    const stmt=sql.prepare(text);
    return {bind(...args){return {async first(){rows=stmt.all(...args);return rows[0]??null;}};}};
  }};
  const start=performance.now();
  const response=await invoicePortfolioRoute(req,measured,new Headers());
  const elapsed=performance.now()-start;
  assert.equal(calls,1);
  assert.equal(rows.length,1);
  assert.equal(response.status,status);
  const raw=await response.text();
  if(family==="home")assert.doesNotMatch(raw,/FOREIGN/);
  return {data:JSON.parse(raw),elapsed,rows:rows.length,sqlBytes:bytes(rows),responseBytes:Buffer.byteLength(raw)};
}
async function measure(name,args,expected){
  const first=await query(args);
  const {data,rows,sqlBytes,responseBytes}=first;
  assert.deepEqual(data.totals,expected);
  const times=[];
  for(let i=0;i<rounds;i++){
    const next=await query(args);
    assert.deepEqual(next.data,data);
    assert.equal(next.sqlBytes,sqlBytes);
    times.push(next.elapsed);
  }
  times.sort((a,b)=>a-b);
  const p=q=>Number(times[Math.ceil(times.length*q)-1].toFixed(3));
  metrics[name]={rows,sqlBytes,responseBytes,documents:data.invoices.length,p50LocalMs:p(.5),p95LocalMs:p(.95)};
  return data;
}
const totals=(n,due,overdue,refund)=>({invoiceCount:n,dueMinor:String(due),overdueMinor:String(overdue),refundDueMinor:String(refund)});
try{
  sql.exec(`INSERT INTO legal_entities(family_id,id,name,country,tax_identifier) VALUES
    ('home','entity','Local','EC','TEST-001'),('away','entity','Foreign','EC','TEST-001');
    UPDATE books SET legal_entity_id='entity',time_zone='America/Guayaquil';
    UPDATE sessions SET expires_at=9000000000000;`);
  await seed("home",500);
  await seed("away",1);
  const eventRows=sql.prepare("SELECT count(*) n FROM invoice_inbox_events WHERE family_id='home'").get().n;
  assert.equal(eventRows,2000);
  const changes=()=>sql.prepare("SELECT total_changes() n").get().n;
  const before=changes();
  await measure("issued",{cutoff:0},totals(500,5000000,0,0));
  await measure("paid",{cutoff:1},totals(500,1250000,625000,0));
  await measure("overdue",{cutoff:1,filter:"overdue"},totals(250,625000,625000,0));
  await measure("credited",{cutoff:2},totals(500,0,0,500000));
  const final=totals(500,0,0,125000);
  const all=await measure("refunded",{},final);
  assert.equal(all.invoices.length,500);
  assert.equal(new Set(all.invoices.map(row=>row.invoiceId)).size,500);
  for(const row of all.invoices){
    const n=Number(row.invoiceId.slice(4));
    assert.equal(row.number,"LOCAL-"+n);
    assert.equal(row.state,n%2?"refund_due":"settled");
    assert.equal(row.netCollectedMinor,n%2?"7000":"6500");
    assert.equal(row.netMinor,"6500");
  }
  await measure("refundDue",{filter:"refund_due"},totals(250,0,0,125000));
  const first=await measure("firstPage",{full:false},final);
  const pages=[...first.invoices];
  let cursor=first.nextOffset;
  for(let i=1;i<20;i++){
    assert.equal(cursor,25*i);
    const {data}=await query({full:false,offset:cursor});
    assert.deepEqual(data.totals,final);
    pages.push(...data.invoices);
    cursor=data.nextOffset;
  }
  assert.equal(cursor,null);
  assert.deepEqual(pages,all.invoices);
  const foreign=await measure("otherFamily",{family:"away",user:"c"},totals(1,0,0,900));
  assert.equal(foreign.invoices[0].number,"FOREIGN-0");
  await measure("otherProject",{book:"two"},totals(0,0,0,0));
  for(const user of ["b","c"])assert.equal((await query({user,status:404})).data.code,"NOT_FOUND");
  assert.equal(changes(),before);
  console.log(JSON.stringify({node:process.version,sqlite:sql.prepare("SELECT sqlite_version() v").get().v,rounds,eventRows,metrics},null,2));
}finally{sql.close();}
