import assert from "node:assert/strict";
import {test} from "node:test";
import {fixture} from "./planning-fixture.ts";

const {budgetFile,validateBudget}=await import("../public/budget-export.js" as string);
const {currencyCatalog}=await import("../public/currency-catalog.js" as string);
const month="2024-02";
const book={familyId:"home",id:"one",role:"reader",name:"Taller Ágil",currency:"USD"};
const sample={id:"a",name:"Salud",revision:1,spentMinor:"350",limitMinor:"500",archivedAt:null,note:"PRIVATE"};
const data={currency:"USD",month,categories:[
  sample,{...sample,id:"b",name:"Educación",spentMinor:"700",archivedAt:2},
  {...sample,id:"c",name:"=SUM(1)",limitMinor:null,spentMinor:"123"},
  {...sample,id:"d",name:"Ж",spentMinor:"-50"},
  {...sample,id:"e",name:"Ropa",spentMinor:"500"},
]};
async function content(blob:Blob){
  const bytes=Buffer.from(await blob.arrayBuffer());
  if(blob.type==="application/pdf"){
    return [...bytes.toString("latin1").matchAll(/<([0-9a-f]+)> Tj/g)]
      .map(match=>Buffer.from(match[1],"hex").toString("latin1")).join("\n");
  }
  assert.equal(bytes.subarray(0,2).toString(),"PK");
  return bytes.toString();
}

test("budget export reconciles capped and uncapped spending without offsetting category excess",async()=>{
  for(const role of ["reader","administrator","owner"]) for(const lang of ["es","en"]){
    const text=await content(budgetFile(data,{...book,role},month,lang,"pdf"));
    const sheet=await content(budgetFile(data,{...book,role},month,lang,"xlsx"));
    for(const key of [month,book.name,"USD","Educación","=SUM(1)",lang==="es"?"Sin límite":"No limit",
      lang==="es"?"Archivado":"Archived",lang==="es"?"Saldo por reversos":"Net reversal credit"]){
      assert.ok(text.includes(key),key);
      assert.ok(sheet.includes(key),key);
    }
    assert.match(text,/\[U\+0416\]/);
    assert.ok(sheet.includes("Ж"));
    assert.doesNotMatch(text+sheet,/<f>|PRIVATE/);
    for(const value of ["20.00","16.23","15.00","1.23","7.00","2.00","-0.50","5.50"]){
      assert.ok(text.includes(lang==="es"?value.replace(".",","):value),value);
      assert.ok(sheet.includes("<v>"+value+"</v>"),value);
    }
    assert.match(sheet,/autoFilter ref="A1:J6"/);
  }
});

test("budget files reject stale scope, invalid values, duplicate IDs, invalid dates and unbounded input",()=>{
  for(const who of ["cashier","guest",null]) assert.throws(()=>budgetFile(data,{...book,role:who},month,"es","xlsx"));
  for(const period of ["2024-03","2024-00","2024-13",null,undefined]) assert.throws(()=>budgetFile(data,book,period,"es","pdf"));
  for(const patch of [{currency:"EUR"},{categories:[]},{categories:[sample,sample]},{categories:Array(501).fill(sample)}]){
    assert.throws(()=>budgetFile({...data,...patch},book,month,"es","xlsx"));
  }
  for(const patch of [{id:""},{name:"bad\nfield"},{spentMinor:0},{spentMinor:"-0"},{spentMinor:"9223372036854775808"},
    {spentMinor:"0.2"},{revision:0},{limitMinor:0},{limitMinor:"0"},{limitMinor:"1000000000001"},{limitMinor:"-20"},{archivedAt:"0"}]){
    assert.throws(()=>validateBudget({...data,categories:[{...sample,...patch}]},book,month));
  }
  assert.throws(()=>budgetFile(data,book,month,"fr","pdf"));
  assert.throws(()=>budgetFile(data,book,month,"es","csv"));
});

test("budget precision covers the entire native currency catalog, 500 rows and Excel's 15-digit limit",async()=>{
  for(const {code,digits} of currencyCatalog){
    const expected=digits?"0."+"0".repeat(digits-1)+"1":"1";
    const info={...data,currency:code,categories:[{...sample,spentMinor:"1"}]};
    const context={...book,currency:code};
    const text=await content(budgetFile(info,context,month,"en","pdf"));
    const sheet=await content(budgetFile(info,context,month,"en","xlsx"));
    assert.ok(text.includes("Net spending | "+expected),code);
    assert.ok(sheet.includes("<v>"+expected+"</v>"),code);
  }
  const big={...data,categories:Array.from({length:500},(_,i)=>({...sample,id:String(i),name:"Row"+i,spentMinor:"9007199254740993"}))};
  const sheet=await content(budgetFile(big,book,month,"en","xlsx"));
  assert.match(sheet,/t="inlineStr"><is><t xml:space="preserve">90071992547409\.93</);
  const text=await content(budgetFile(big,book,month,"en","pdf"));
  assert.ok(text.includes("Row499"));
  assert.ok(text.includes("45035996273704965.00"));
});

test("budget export accepts the D1 reader response and posts no new transaction",async()=>{
  const {sql,call}=await fixture();
  try{
    const path="budgets?month="+month;
    assert.equal((await call(path,"POST",{categoryId:"expense",revision:0,limitMinor:"1050",currency:"USD"})).status,201);
    const result=await call(path,"GET",undefined,"b");
    assert.equal(result.status,200);
    assert.match(await content(budgetFile(result.body,book,month,"en","pdf")),/10\.50/);
    assert.equal(sql.prepare("SELECT count(*) n FROM journal_entries").get()?.n,0);
  }finally{sql.close();}
});
