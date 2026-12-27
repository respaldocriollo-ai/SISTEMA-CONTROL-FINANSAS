import assert from "node:assert/strict";
import {test} from "node:test";
const {checkFiscal}=await import("../public/fiscal-workpaper.js" as string);
const {fiscalMonths,groupFiscalPeriod,fiscalPeriodFile}=await import("../public/fiscal-period.js" as string);
const entity={country:"EC",id:"synthetic",name:"Equipo",taxIdentifier:"0000000000001",archived:false};
const values={invoiceCount:1,incomeMinor:"1200",expenseMinor:"50",netMinor:"1150",
  issuedMinor:"1200",creditedMinor:"100",voidedMinor:"50",documentNetMinor:"1050",collectedMinor:"900",refundedMinor:"0",
  taxBreakdown:{issuedBaseMinor:"1100",issuedTaxMinor:"100",creditedBaseMinor:"90",creditedTaxMinor:"10",
    voidedBaseMinor:"45",voidedTaxMinor:"5",documentBaseNetMinor:"965",documentTaxNetMinor:"85"},
  collectionsByMethod:[{method:"cash",amountMinor:"600"},{method:"transfer",amountMinor:"300"}],
  refundsByMethod:[{method:"cash",amountMinor:"0"}]};
const projects=[
  {...values,bookId:"one",bookName:"=1+1",archived:false,currency:"USD"},
  {...values,bookId:"two",bookName:"Dos",archived:true,currency:"USD"},
  {...values,bookId:"three",bookName:"Tres",archived:false,currency:"JPY",
    collectionsByMethod:[{method:"deposit",amountMinor:"900"}],refundsByMethod:[{method:"transfer",amountMinor:"0"}]}
];
const totals=[
  {currency:"USD",bookCount:2,invoiceCount:2,incomeMinor:"2400",expenseMinor:"100",netMinor:"2300",
    issuedMinor:"2400",creditedMinor:"200",voidedMinor:"100",documentNetMinor:"2100",collectedMinor:"1800",refundedMinor:"0",
    taxBreakdown:{issuedBaseMinor:"2200",issuedTaxMinor:"200",creditedBaseMinor:"180",creditedTaxMinor:"20",
      voidedBaseMinor:"90",voidedTaxMinor:"10",documentBaseNetMinor:"1930",documentTaxNetMinor:"170"},
    collectionsByMethod:[{method:"cash",amountMinor:"1200"},{method:"transfer",amountMinor:"600"}],refundsByMethod:[{method:"cash",amountMinor:"0"}]},
  {currency:"JPY",bookCount:1,...values,collectionsByMethod:[{method:"deposit",amountMinor:"900"}],
    refundsByMethod:[{method:"transfer",amountMinor:"0"}]}
];
const sample=(month:string)=>structuredClone({month,reviewRequired:true,holder:entity,projects,totals});
const fixture=(kind="half")=>new Map<string,ReturnType<typeof sample>>(
  fiscalMonths("2024-02",kind).map((month:string)=>[month,sample(month)]));
const group=(map=fixture())=>groupFiscalPeriod(map,entity,"2024-02","half",checkFiscal);
const file=(map=fixture(),language="es")=>fiscalPeriodFile(map,entity,"2024-02","half",language,checkFiscal);

test("period boundaries use the selected calendar year and reject malformed months or unsupported modes",()=>{
  assert.deepEqual(fiscalMonths("2024-02","month"),["2024-02"]);
  assert.deepEqual(fiscalMonths("2024-06","half"),["2024-01","2024-02","2024-03","2024-04","2024-05","2024-06"]);
  assert.deepEqual(fiscalMonths("2024-07","half"),["2024-07","2024-08","2024-09","2024-10","2024-11","2024-12"]);
  assert.equal(fiscalMonths("2024-12","year").length,12);
  for(const ref of ["2024-00","2024-1","2024-13","0999-01","2024-01-01"]) assert.throws(()=>fiscalMonths(ref,"year"));
  assert.throws(()=>fiscalMonths("2024-12","quarter"));
});

test("each project counts once, currencies and journal/document nets remain separate over all months",()=>{
  for(const [kind,n] of [["month",1],["half",6],["year",12]] as const){
    const map=fixture(kind);
    map.get("2024-02")!.projects.reverse();
    const data=groupFiscalPeriod(map,entity,"2024-02",kind,checkFiscal);
    assert.equal(data.monthly.length,2*n);
    assert.equal(data.projects.length,3);
    assert.equal(data.totals.length,2);
    const [yen,usd]=data.totals;
    assert.deepEqual([yen.currency,yen.bookCount,yen.invoiceCount,yen.netMinor],["JPY",1,n,String(1150*n)]);
    assert.deepEqual([usd.currency,usd.bookCount,usd.invoiceCount,usd.netMinor,usd.documentNetMinor],
      ["USD",2,n*2,String(2300*n),String(2100*n)]);
    const archived=data.projects.find((row:typeof projects[number])=>row.bookId==="two"); assert.equal(archived.archived,true);
    assert.equal(archived.netMinor,String(1150*n));
    assert.equal(usd.taxBreakdown.documentBaseNetMinor,String(1930*n));
    assert.equal(usd.taxBreakdown.documentTaxNetMinor,String(170*n));
    assert.equal(data.monthly.find((row:typeof data.monthly[number])=>row.currency==="USD").taxBreakdown.documentBaseNetMinor,"1930");
  }
});

test("incomplete, duplicate or changed months and altered totals block regeneration of the entire workbook",()=>{
  for(const mutate of [
    (m:ReturnType<typeof sample>)=>{m.holder.id="other";},
    (m:ReturnType<typeof sample>)=>{m.holder.name="Changed";},
    (m:ReturnType<typeof sample>)=>{m.holder.archived=true;},
    (m:ReturnType<typeof sample>)=>{m.holder.country="PE";},
    (m:ReturnType<typeof sample>)=>{m.month="2024-04";},
    (m:ReturnType<typeof sample>)=>{m.projects[0].bookId="other";},
    (m:ReturnType<typeof sample>)=>{m.projects[0].bookName="Changed";},
    (m:ReturnType<typeof sample>)=>{m.projects[0].archived=true;},
    (m:ReturnType<typeof sample>)=>{m.totals[0].netMinor="0";},
    (m:ReturnType<typeof sample>)=>{m.projects[0].currency="JPY";},
    (m:ReturnType<typeof sample>)=>{m.projects=[];m.totals=[];},
    (m:ReturnType<typeof sample>)=>{m.reviewRequired=false;}
  ]){
    const map=fixture();
    group(map);
    mutate(map.get("2024-03")!);
    assert.throws(()=>file(map));
  }
  const map=fixture();
  map.delete("2024-01");
  assert.throws(()=>group(map));
  map.set("2024-12",sample("2024-12"));
  assert.throws(()=>file(map));
});

test("Excel contains a bilingual monthly, summary and project breakdown with safe project names",async()=>{
  for(const lang of ["es","en"]){
    const bytes=Buffer.from(await file(fixture(),lang).arrayBuffer());
    for(const marker of ["sheet3.xml","=1+1","0000000000001","2024-01","2024-06","<v>138.00</v>","<v>6900</v>",
      lang==="es"?"Proyectos":"Projects"]) assert.ok(bytes.includes(marker),marker);
    assert.ok(!bytes.includes("<f>"));
  }
});

test("optional period export reconciles method splits by currency for annual totals and projects",async()=>{
  for(const lang of ["es","en"]){
    const map=fixture("year");
    const xlsx=Buffer.from(await fiscalPeriodFile(map,entity,"2024-02","year",lang,checkFiscal,"xlsx",true).arrayBuffer());
    const pdf=Buffer.from(await fiscalPeriodFile(map,entity,"2024-02","year",lang,checkFiscal,"pdf",true).arrayBuffer());
    for(const marker of [lang==="es"?"Cobros y devoluciones documentales por método":"Document collections and refunds by method",
      lang==="es"?"Efectivo":"Cash",lang==="es"?"Transferencia":"Transfer",lang==="es"?"Depósito":"Deposit","72.00","10800"])
      assert.ok(xlsx.includes(marker),marker);
    const raw=pdf.toString("latin1");
    for(const marker of [lang==="es"?"Cobros":"Collections",lang==="es"?"Efectivo":"Cash",lang==="es"?"Transferencia":"Transfer"])
      assert.ok(raw.includes(Buffer.from(marker).toString("hex")),marker);
    const defaultBytes=Buffer.from(await fiscalPeriodFile(map,entity,"2024-02","year",lang,checkFiscal,"xlsx").arrayBuffer());
    assert.equal(defaultBytes.includes(lang==="es"?"Cobros y devoluciones documentales por método":"Document collections and refunds by method"),false);
  }
});

test("annual period exports include reconciled source tax figures and preserve unavailable legacy periods",async()=>{
  for(const lang of ["es","en"]){
    const map=fixture("year");
    const xlsx=Buffer.from(await fiscalPeriodFile(map,entity,"2024-02","year",lang,checkFiscal,"xlsx").arrayBuffer());
    const pdf=Buffer.from(await fiscalPeriodFile(map,entity,"2024-02","year",lang,checkFiscal,"pdf").arrayBuffer());
    const raw=pdf.toString("latin1");
    for(const marker of [lang==="es"?"Bases e impuestos consignados en documentos":"Document stated bases and taxes",
      lang==="es"?"Base documental neta":"Net document base",lang==="es"?"calcula impuestos":"does not calculate taxes","231.60","20.40"]){
      assert.ok(xlsx.includes(marker),marker);
      assert.ok(raw.includes(Buffer.from(marker).toString("hex")),marker);
    }
    const legacy=fixture("year");
    (legacy.get("2024-03")!.projects[0] as unknown as {taxBreakdown:typeof values.taxBreakdown|null}).taxBreakdown=null;
    (legacy.get("2024-03")!.totals[0] as unknown as {taxBreakdown:typeof values.taxBreakdown|null}).taxBreakdown=null;
    const unavailable=lang==="es"?"No disponible en documentos antiguos":"Unavailable in older documents";
    assert.ok(Buffer.from(await fiscalPeriodFile(legacy,entity,"2024-02","year",lang,checkFiscal).arrayBuffer()).includes(unavailable));
  }
});

test("period PDF identifies the entity and currency in every group and refuses partial months",async()=>{
  for(const lang of ["es","en"]){
    const map=fixture("year");
    const download=()=>fiscalPeriodFile(map,entity,"2024-02","year",lang,checkFiscal,"pdf");
    const pdf=download();
    assert.equal(pdf.type,"application/pdf");
    const raw=Buffer.from(await pdf.arrayBuffer()).toString("latin1");
    for(const text of ["2024-12","2024-01","USD","JPY",entity.taxIdentifier,"Equipo","Dos","Tres","276.00"])
      assert.ok(raw.includes(Buffer.from(text).toString("hex")),text);
    map.delete("2024-11");
    assert.throws(download);
  }
});
