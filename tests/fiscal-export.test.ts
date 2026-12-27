import assert from "node:assert/strict";
import {test} from "node:test";

const {checkFiscal,fiscalFile}=await import("../public/fiscal-workpaper.js" as string);
const holder={country:"EC",name:"Example",id:"holder",taxIdentifier:"0000000000001",archived:false};
const month="2024-02";
const common={currency:"USD",invoiceCount:1,incomeMinor:"550",expenseMinor:"50",netMinor:"500",
  issuedMinor:"700",creditedMinor:"120",voidedMinor:"0",documentNetMinor:"580",collectedMinor:"400",refundedMinor:"10"};
const sample={month,holder,reviewRequired:true,projects:[
  {...common,bookId:"a",bookName:"=1+1",archived:false},
  {...common,bookId:"b",bookName:"Archive",currency:"JPY",archived:true}
],totals:[{...common,bookCount:1},{...common,bookCount:1,currency:"JPY"}]};

test("fiscal review exports distinct document and book worksheets without executing project names",async()=>{
  for(const locale of ["es","en"]){
    const blob=fiscalFile(sample,holder,month,locale);
    const bytes=Buffer.from(await blob.arrayBuffer());
    for(const value of ["sheet3.xml","0000000000001","=1+1","<v>5.80</v>","<v>5.00</v>","<v>580</v>","<v>500</v>",
      locale==="es"?"Documentos":"Documents"]) assert.ok(bytes.includes(value),value);
    assert.equal(bytes.includes("<f>"),false);
  }
});

test("review refuses a reused report after scope or date changes and detects total discrepancies",()=>{
  assert.throws(()=>checkFiscal(sample,holder,"2024-03"));
  assert.throws(()=>checkFiscal(sample,{...holder,id:"another"},month));
  assert.throws(()=>checkFiscal(sample,{...holder,taxIdentifier:"0000000000002"},month));
  for(const patch of [{projects:[]},{totals:[]},{reviewRequired:false},{projects:[...sample.projects,...sample.projects]},
    {totals:[{...sample.totals[0],collectedMinor:"401"},sample.totals[1]]},
    {projects:[{...sample.projects[0],netMinor:"580"},sample.projects[1]]}]){
    assert.throws(()=>fiscalFile({...sample,...patch},holder,month,"es"));
  }
});
