import assert from "node:assert/strict";
import {test} from "node:test";
const {filingsFile,filingAmount}=await import("../public/fiscal-filings.js" as string);
test("filing amounts use exact USD cents, optional zero and no thousands syntax",()=>{
  assert.equal(filingAmount(""),null);
  assert.equal(filingAmount("0"),"0");
  assert.equal(filingAmount("123,4"),"12340");
  assert.equal(filingAmount("10000000000.00"),"1000000000000");
  for(const input of ["-2","01.25","1.234","1,000.00","10000000000.01","1e4"]) assert.throws(()=>filingAmount(input));
});
test("filing workbook keeps one current state per obligation and period, scoped to entity",async()=>{
  const holder={id:"legal",name:"=SUM(A2)",taxIdentifier:"0000000000001"};
  const item={obligation:"income",state:"paid",date:"2025-04-15",period:"2024",amountMinor:"3725",reference:"TEST-01",revision:2,recordedAt:1700000000000};
  const data={holderId:holder.id,year:"2024",currency:"USD",obligations:["income"],filings:[item]};
  const file=(override={})=>filingsFile({...data,...override},holder,"2024","es");
  const bytes=Buffer.from(await file().arrayBuffer());
  for(const value of ["<v>37.25</v>","Pagada","TEST-01","0000000000001"]) assert.ok(bytes.includes(value));
  assert.equal(bytes.includes("<f>"),false);
  for(const bad of [{holderId:"other"},{year:"2023"},{currency:"EUR"},{filings:[item,item]},
      {filings:[{...item,period:"2024-13"}]},{filings:[{...item,period:"2023-S2"}]}]) assert.throws(()=>file(bad));
});

test("internal tax PDFs repeat the entity, keep paid references and refuse incomplete or invalid records",async()=>{
  const holder={id:"legal",name:"Taller",taxIdentifier:"0000000000001"};
  const filings=Array.from({length:12},(_,i)=>({obligation:"vat",state:"paid",date:"2025-04-15",
    period:"2024-"+String(i+1).padStart(2,"0"),amountMinor:"3725",reference:"PAY-"+i,revision:2,recordedAt:1700000000000}));
  const data={holderId:holder.id,year:"2024",currency:"USD",obligations:["vat"],filings};
  const pdf=filingsFile(data,holder,"2024","en","pdf");
  assert.equal(pdf.type,"application/pdf");
  const raw=Buffer.from(await pdf.arrayBuffer()).toString("latin1");
  for(const word of ["Internal use only","Taller",holder.taxIdentifier]) assert.ok(raw.split(Buffer.from(word).toString("hex")).length>=3);
  assert.ok(raw.includes(Buffer.from("PAY-11").toString("hex")));
  for(const format of ["pdf","xlsx"]){
    assert.throws(()=>filingsFile({...data,nextBefore:5},holder,"2024","es",format));
    for(const bad of [{amountMinor:"0"},{amountMinor:"1000000000001"},{reference:null},{reference:"1234567890"},{date:"2025-02-30"}])
      assert.throws(()=>filingsFile({...data,filings:[{...filings[0],...bad}]},holder,"2024","es",format));
  }
});
