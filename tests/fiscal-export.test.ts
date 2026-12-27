import assert from "node:assert/strict";
import {test} from "node:test";

const {checkFiscal,fiscalFile,fiscalPdf}=await import("../public/fiscal-workpaper.js" as string);
const holder={country:"EC",name:"Example",id:"holder",taxIdentifier:"0000000000001",archived:false};
const month="2024-02";
const common={currency:"USD",invoiceCount:1,incomeMinor:"550",expenseMinor:"50",netMinor:"500",
  issuedMinor:"700",creditedMinor:"120",voidedMinor:"0",documentNetMinor:"580",collectedMinor:"400",refundedMinor:"10",
  collectionsByMethod:[{method:"cash",amountMinor:"100"},{method:"transfer",amountMinor:"300"}],
  refundsByMethod:[{method:"cash",amountMinor:"10"}]};
const sample={month,holder,reviewRequired:true,projects:[
  {...common,bookId:"a",bookName:"=1+1",archived:false},
  {...common,bookId:"b",bookName:"Archive",currency:"JPY",archived:true}
],totals:[{...common,bookCount:1},{...common,bookCount:1,currency:"JPY"}]};
const taxBreakdown={issuedBaseMinor:"600",issuedTaxMinor:"100",creditedBaseMinor:"100",creditedTaxMinor:"20",
  voidedBaseMinor:"0",voidedTaxMinor:"0",documentBaseNetMinor:"500",documentTaxNetMinor:"80"};
const taxedSample={...sample,projects:sample.projects.map(row=>({...row,taxBreakdown})),
  totals:sample.totals.map(row=>({...row,taxBreakdown}))};

test("fiscal review exports distinct document and book worksheets without executing project names",async()=>{
  for(const locale of ["es","en"]){
    const blob=fiscalFile(sample,holder,month,locale);
    const bytes=Buffer.from(await blob.arrayBuffer());
    for(const value of ["sheet3.xml","0000000000001","=1+1","<v>5.80</v>","<v>5.00</v>","<v>580</v>","<v>500</v>",
      locale==="es"?"Documentos":"Documents"]) assert.ok(bytes.includes(value),value);
    assert.equal(bytes.includes("<f>"),false);
  }
});

test("fiscal PDF keeps exact currency totals, separate journal/documents and an explicit non-official warning in ES/EN",async()=>{
  for(const locale of ["es","en"]){
    const blob=fiscalPdf(sample,holder,month,locale);
    const xlsx=Buffer.from(await fiscalFile(sample,holder,month,locale).arrayBuffer());
    assert.equal(blob.type,"application/pdf");
    const bytes=Buffer.from(await blob.arrayBuffer());
    assert.ok(bytes.subarray(0,8).toString("ascii").startsWith("%PDF-1."));
    const contains=(text:string)=>bytes.includes(Buffer.from(text).toString("hex"));
    for(const marker of [
      "0000000000001", "2024-02", "USD", "JPY", "5.50", "0.50", "5.00", "5.80", "4.00", "0.10",
      "=1+1", "Archive", "Total", locale==="es"?"Diario":"Journal", locale==="es"?"Documentos":"Documents",
      locale==="es"?"No es un documento oficial":"This is not an official document",
      locale==="es"?"verificado con el SRI":"verified with the SRI",
      locale==="es"?"calcula impuestos":"calculate taxes",
      locale==="es"?"conversiones":"No conversions"
    ]) assert.ok(contains(marker),marker);
    for(const amount of ["5.50","0.50","5.00","5.80","4.00","0.10","550","500","580"])
      assert.ok(xlsx.includes(`<v>${amount}</v>`),`Excel total ${amount}`);
  }
});

test("optional workpaper method detail reconciles collection and refund values in PDF and Excel",async()=>{
  for(const locale of ["es","en"]){
    const xlsx=Buffer.from(await fiscalFile(sample,holder,month,locale,true).arrayBuffer());
    const pdf=Buffer.from(await fiscalPdf(sample,holder,month,locale,true).arrayBuffer());
    const contains=(text:string)=>pdf.includes(Buffer.from(text).toString("hex"));
    for(const value of [locale==="es"?"Cobros y devoluciones documentales por método":"Document collections and refunds by method",
      locale==="es"?"Efectivo":"Cash",locale==="es"?"Transferencia":"Transfer",locale==="es"?"Devolución":"Refund"])
      assert.ok(xlsx.includes(value),value);
    for(const value of [locale==="es"?"Cobros":"Collections",locale==="es"?"Efectivo":"Cash",
      locale==="es"?"Transferencia":"Transfer",locale==="es"?"Cobro":"Collection","1.00","3.00","0.10"])
      assert.ok(contains(value),value);
    const defaultXlsx=Buffer.from(await fiscalFile(sample,holder,month,locale).arrayBuffer());
    assert.equal(defaultXlsx.includes(locale==="es"?"Cobros y devoluciones documentales por método":"Document collections and refunds by method"),false);
  }
});

test("document base and stated tax appear in both exports with unavailable legacy data and a clear scope note",async()=>{
  for(const locale of ["es","en"]){
    const xlsx=Buffer.from(await fiscalFile(taxedSample,holder,month,locale).arrayBuffer());
    const pdf=Buffer.from(await fiscalPdf(taxedSample,holder,month,locale).arrayBuffer());
    const contains=(text:string)=>pdf.includes(Buffer.from(text).toString("hex"));
    for(const marker of [locale==="es"?"Bases e impuestos consignados en documentos":"Document stated bases and taxes",
      locale==="es"?"Base emitida":"Issued base",locale==="es"?"Impuesto documental neto":"Net document tax",
      locale==="es"?"calcula impuestos":"does not calculate taxes","5.00","0.80"]){
      assert.ok(xlsx.includes(marker),marker);
      assert.ok(contains(marker),marker);
    }
    assert.equal(xlsx.includes("Unavailable in older documents"),false);
    const legacy={...taxedSample,projects:[{...taxedSample.projects[0],taxBreakdown:null},taxedSample.projects[1]],
      totals:[{...taxedSample.totals[0],taxBreakdown:null},taxedSample.totals[1]]};
    const oldXlsx=Buffer.from(await fiscalFile(legacy,holder,month,locale).arrayBuffer());
    const oldPdf=Buffer.from(await fiscalPdf(legacy,holder,month,locale).arrayBuffer());
    const unavailable=locale==="es"?"No disponible en documentos antiguos":"Unavailable in older documents";
    assert.ok(oldXlsx.includes(unavailable));
    assert.ok(oldPdf.includes(Buffer.from(unavailable).toString("hex")));
  }
});

test("review refuses a reused report after scope or date changes and detects total discrepancies",()=>{
  assert.throws(()=>checkFiscal(sample,holder,"2024-03"));
  assert.throws(()=>checkFiscal(sample,{...holder,id:"another"},month));
  assert.throws(()=>checkFiscal(sample,{...holder,taxIdentifier:"0000000000002"},month));
  for(const patch of [{projects:[]},{totals:[]},{reviewRequired:false},{projects:[...sample.projects,...sample.projects]},
    {totals:[{...sample.totals[0],collectedMinor:"401"},sample.totals[1]]},
    {projects:[{...sample.projects[0],collectionsByMethod:[{method:"cash",amountMinor:"399"}]},sample.projects[1]]},
    {projects:[{...sample.projects[0],netMinor:"580"},sample.projects[1]]}]){
    assert.throws(()=>fiscalFile({...sample,...patch},holder,month,"es"));
    assert.throws(()=>fiscalPdf({...sample,...patch},holder,month,"es"));
  }
  const invalidTax={...taxedSample,projects:[{...taxedSample.projects[0],taxBreakdown:{...taxBreakdown,issuedTaxMinor:"99"}},taxedSample.projects[1]]};
  assert.throws(()=>fiscalFile(invalidTax,holder,month,"es"));
  assert.throws(()=>fiscalPdf(invalidTax,holder,month,"es"));
});
