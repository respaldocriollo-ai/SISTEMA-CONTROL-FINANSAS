import assert from "node:assert/strict";
import {test} from "node:test";
const {portfolioPdf}=await import("../public/invoice-portfolio.js" as string);
const scope={bookId:"private-book",bookName:"Local Ñ",issuerTaxId:"00123",currency:"USD",asOf:"2024-02-29",state:"all",offset:0};
const invoice={invoiceId:"private-id",number:"0001",date:"2024-02-01",dueDate:"2024-02-15",state:"overdue",
  establishment:"001",pointOfSale:"002",netMinor:"10000",netCollectedMinor:"2500",dueMinor:"7500",refundDueMinor:"0",note:"private"};
const sample={...scope,reviewRequired:true,holderId:"private-issuer",holderName:"Tienda",nextOffset:null,
  invoices:[invoice,{...invoice,invoiceId:"private-return",number:"0002",state:"refund_due",netMinor:"2200",refundDueMinor:"300",dueMinor:"0"}],
  totals:{invoiceCount:2,dueMinor:"7500",overdueMinor:"7500",refundDueMinor:"300"}};
async function pages(blob:Blob){
  assert.equal(blob.type,"application/pdf");
  const raw=await blob.text();
  assert.ok(raw.startsWith("%PDF-1.4"));
  const positions=[...raw.matchAll(/(-?[\d.]+) (-?[\d.]+) Td </g)];
  assert.ok(positions.length>0);
  for(const [,x,y] of positions)assert.ok(+x>=32&&+x<564&&+y>=18&&+y<=830, "text within A4 margins");
  return [...raw.matchAll(/\nstream\n([\s\S]+?)\nendstream/g)].map(m=>
    [...m[1].matchAll(/<([a-f0-9]*)> Tj/g)].map(line=>Buffer.from(line[1],"hex").toString("latin1")).join("\n"));
}
test("bilingual invoice PDF distinguishes overdue from refunds and excludes private fields",async()=>{
  for(const lang of ["es","en"]){
    const [text]=await pages(portfolioPdf(sample,scope,lang));
    for(const field of ["00123","Local Ñ","Tienda","2024-02-29","0001","0002","USD"])assert.ok(text.includes(field));
    assert.doesNotMatch(text,/private/);
    assert.match(text,lang==="es"?/De los cuales vencidos\n75,00/:/Of which overdue\n75.00/);
    assert.match(text,lang==="es"?/Por devolver\n3,00/:/Refund due\n3.00/);
    assert.match(text,lang==="es"?/conciliación bancaria/:/bank reconciliation/);
  }
});
test("every page retains cutoff, filter and currency, every document appears once including #500",async()=>{
  const invoices=Array.from({length:500},(_,i)=>({...invoice,invoiceId:"private"+i,number:"INV-"+String(i+1).padStart(3,"0")}));
  const zone={...scope,currency:"CLF",state:"overdue"};
  const many={...sample,...zone,invoices,totals:{invoiceCount:500,dueMinor:"3750000",overdueMinor:"3750000",refundDueMinor:"0"}};
  const docs=await pages(portfolioPdf(many,zone,"en"));
  assert.ok(docs.length>1);
  for(const text of docs){
    for(const key of ["Overdue","CLF","2024-02-29","00123","0.7500"])assert.ok(text.includes(key));
    assert.ok(text.match(/INV-\d+/g)?.length);
  }
  assert.deepEqual(docs.join("\n").match(/INV-\d+/g),invoices.map(i=>i.number));
  assert.throws(()=>portfolioPdf({...many,invoices:invoices.slice(0,25)},zone,"en"));
});
test("invoice PDF rejects duplicates, wrong scope, unbalanced lines and totals",()=>{
  for(const patch of [{bookId:"two"},{asOf:"2024-03-01"},{state:"pending"},{reviewRequired:false},
    {invoices:[invoice,invoice]},{totals:{...sample.totals,refundDueMinor:"0"}},
    {invoices:[{...invoice,netCollectedMinor:"2501"},sample.invoices[1]]}]){
    assert.throws(()=>portfolioPdf({...sample,...patch},scope,"es"));
  }
});
