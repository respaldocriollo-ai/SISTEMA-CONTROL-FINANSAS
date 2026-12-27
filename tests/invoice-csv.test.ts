import assert from "node:assert/strict";
import {test} from "node:test";
import {normalizeInvoiceEvent,projectInvoiceBatch,type InvoiceScope} from "../src/integrations/invoice.ts";
const {parseInvoiceCsv,invoiceCsvTemplate,invoiceCsvError,invoiceCsvIssues,invoiceCsvReport}=await import("../public/invoice-csv.js" as string);
const today="2024-02-29";
const scope:InvoiceScope={enabled:true,connectionId:"manual",familyId:"family",bookId:"book",legalEntityId:"holder",
  today,issuerTaxId:"TEST-001",establishment:"001",pointOfSale:"002",currency:"USD"};
const source:string=invoiceCsvTemplate("USD",today);
const [header,...rows]=source.slice(1).trimEnd().split("\r\n");
const keys=header.split(",");
function edit(index:number,changes:Record<string,string>){
  return [header,...rows.map((line,i)=>{
    if(index!==i) return line;
    const fields=line.split(",");
    for(const [key,value] of Object.entries(changes)){
      const position=keys.indexOf(key);
      assert.ok(position>=0,key);
      fields[position]=value;
    }
    return fields.join(",");
  })].join("\n");
}
const read=(text:string)=>parseInvoiceCsv(text,today);

test("provider CSV template round-trips through the canonical Worker projector without posting",()=>{
  for(const currency of ["USD","JPY","KWD","CLF"]){
    const input=read(invoiceCsvTemplate(currency,today));
    const results=projectInvoiceBatch({...scope,currency},input);
    assert.equal(results.reviewRequired,true);
    assert.deepEqual(results.events.map(event=>event.kind),["issued","paid","credit","refunded","voided"]);
    assert.equal(results.events[0].establishment,"001");
    assert.deepEqual(results.events[1],{...input[1],lines:[{method:"cash",amountMinor:"1000"},{method:"transfer",amountMinor:"5000"}]});
    assert.equal(results.invoices[0].refundedMinor,"250");
    assert.equal(results.invoices[0].dueMinor,"0");
    assert.equal(results.invoices[0].refundDueMinor,"5750");
  }
});

test("CSV supports quoted cells, semicolons, keys, all methods, full limits and updates to an existing invoice",()=>{
  const quoted=[header,...rows].map(line=>line.split(",").map(cell=>'"'+cell+'"').join(";")).join("\n");
  assert.deepEqual(read(quoted),read(source));
  const update=read([header,rows[1]].join("\n"));
  assert.equal(normalizeInvoiceEvent(scope,update[0]).kind,"paid");
  const all=edit(1,{cash:"1",transfer:"2",deposit:"3",credit_card:"4",debit_card:"5",card:"6",other:"5979"});
  const normalized=normalizeInvoiceEvent(scope,read(all)[1]);
  assert.ok(normalized.kind==="paid" && normalized.lines.length===7);
  const max=edit(0,{baseMinor:"1000000000000",taxMinor:"0",amountMinor:"1000000000000",fiscalKey:"KEY-1"});
  assert.equal(read(max)[0].fiscalKey,"KEY-1");
  const batch=(count:number)=>[header,...Array.from({length:count},(_,i)=>rows[0].replace("e1","id"+i)
    .replace("DEMO","invoice"+i).replace("0001","number"+i))].join("\n");
  assert.equal(projectInvoiceBatch(scope,read(batch(20))).events.length,20);
  assert.throws(()=>read(batch(21)),/size/);
  assert.throws(()=>read("A".repeat(48*1024+1)),/size/);
  assert.throws(()=>read("á".repeat(25*1024)),/size/);
});

test("CSV rejects malformed structure, formula expressions, ambiguous amounts, wrong scope and repeated identifiers",()=>{
  for(const text of [header,source.replace("currency","note"),source.replace("cash","transfer"),
    source.replace("e1",'"e1'),source.replace("e1",'"e1\ne2"'),source.replace("e1","e1;"),
    source.replace("e1","e1,"),source.replace("e1"," e1"),source.replace("e1","=1+2"),
    source.replace("e1","@SUM(A1)"),source.replace("e1","-1"),source.replace("e1","+1"),
    source.replace("e1","\te1"),source.replace("e1","__proto__"),source.replace("e1","e1\x00"),
    source.replace("issued","constructor"),source.replace("issued","ISSUED"),
    source.replace("e1","e2"),edit(1,{version:"1"}),edit(2,{version:"2"}),
    edit(1,{version:"9007199254740992"}),edit(1,{version:"02"}),
    edit(1,{cash:"1.000"}),edit(1,{cash:"01000"}),edit(1,{cash:"1e3"}),edit(1,{cash:"0"}),
    edit(0,{amountMinor:"1000000000001"}),edit(0,{baseMinor:"1"}),edit(1,{transfer:"40"}),
    edit(0,{dueDate:"2024-02-28"}),edit(0,{date:"2024-02-30"}),edit(1,{date:"2024-03-01"}),
    edit(0,{pointOfSale:"A".repeat(33)}),edit(1,{currency:"EUR"}),edit(1,{establishment:"333"}),
    edit(1,{issuerTaxId:"OTHER"}),edit(1,{currency:"ZZZ"}),edit(4,{paymentId:"p1"}),edit(2,{creditId:""}),
    edit(3,{refundId:""}),edit(2,{cash:"1"}),edit(4,{amountMinor:"0"})]){
    assert.throws(()=>read(text));
  }
  assert.throws(()=>invoiceCsvTemplate("=2",today));
  assert.throws(()=>invoiceCsvTemplate("USD","=2"));
});

test("CSV error messages include the physical row, never echo raw data, and defer semantic history to D1 validation",()=>{
  assert.throws(()=>read(edit(1,{cash:"private_marker"})),error=>{
    assert.match(invoiceCsvError(error,"es"),/^Fila 3\./);
    assert.match(invoiceCsvError(error,"en"),/^Row 3\./);
    assert.ok(!invoiceCsvError(error,"es").includes("private_marker"));
    return true;
  });
  assert.equal(invoiceCsvError(new Error("other"),"es"),"");
  const tooMuch=edit(1,{transfer:"10999",amountMinor:"11999"});
  assert.throws(()=>projectInvoiceBatch(scope,read(tooMuch)),/PAYMENT_EXCEEDS_DUE/);
  assert.throws(()=>projectInvoiceBatch({...scope,issuerTaxId:"other"},read(source)),/ISSUER_SCOPE_MISMATCH/);
});

test("CSV lists one local issue per faulty line, reports only fixed labels and never imports a subset",()=>{
  const invalid=edit(1,{cash:"=PRIVATE"}).replace("10000,1500","10000,500")
    .replace("e3,","e1,").replace("e4,","e1,").replace("e5,","PRIVATE,").replace("voided","@PRIVATE");
  assert.throws(()=>read(invalid),error=>{
    const issues=invoiceCsvIssues(error);
    assert.deepEqual(issues.map((item:Error & {row:number,field:string})=>[item.row,item.field,item.message]),
      [[2,"amountMinor","amount"],[3,"cash","amount"],[5,"eventId","duplicate"],[6,"kind","value"]]);
    for(const lang of ["es","en"]){
      const csv=invoiceCsvReport(error,lang);
      assert.match(csv,lang==="es"?/Corrección/:/Correction/);
      assert.equal(csv.trim().split("\r\n").length,5);
      assert.doesNotMatch(csv,/PRIVATE|TEST-001|DEMO|10000|[=@+]/);
    }
    return true;
  });
  assert.throws(()=>parseInvoiceCsv(source,today,{...scope,pointOfSale:"003"}),error=>{
    assert.equal(invoiceCsvIssues(error).length,5);
    assert.match(invoiceCsvReport(error,"es"),/"2","pointOfSale","scope"/);
    return true;
  });
  assert.throws(()=>invoiceCsvReport(new Error("PRIVATE"),"es"));
  assert.throws(()=>read(source.replace("currency","=PRIVATE")),error=>{
    assert.match(invoiceCsvReport(error,"en"),/"1","","header"/);
    assert.doesNotMatch(invoiceCsvReport(error,"en"),/PRIVATE/);
    return true;
  });
});
