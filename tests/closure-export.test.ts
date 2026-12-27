import {test} from "node:test";
import assert from "node:assert/strict";

const {closureActions,closureFile}=await import("../public/closure-export.js" as string);
const context={currency:"USD",timeZone:"America/Guayaquil",role:"owner",name:"PRIVATE_BOOK"};
const closure={
  date:"2024-02-29",closedAt:Date.parse("2024-03-02T04:01:09Z"),closedBy:"PRIVATE_ID",closedByUsername:"PRIVATE_USERNAME",
  lateReason:"PRIVATE_REASON",note:"PRIVATE_NOTE",id:"12b789ab-cdef-4000-bd12-122233334444",currency:"USD",
  openingCashMinor:"1200",cashNetMinor:"400",internalCashNetMinor:"0",expectedCashMinor:"1600",
  countedCashMinor:"1550",differenceMinor:"-50",transferNetMinor:"1024",depositNetMinor:"-530",
  creditCardNetMinor:"1300",debitCardNetMinor:"4300",cardNetMinor:"100",otherNetMinor:"890",unspecifiedCount:2,
  laterEntries:1,isComplete:false
};
function pdfText(bytes:Buffer){
  assert.ok(bytes.toString("latin1").startsWith("%PDF-"));
  const texts=[...bytes.toString("latin1").matchAll(/<([0-9a-f]+)> Tj/g)];
  return texts.map(hit=>Buffer.from(hit[1],"hex").toString("latin1")).join("\n");
}
async function contents(file:Blob,format:string){
  const bytes=Buffer.from(await file.arrayBuffer());
  if(format==="pdf") return pdfText(bytes);
  assert.equal(bytes.subarray(0,2).toString(),"PK");
  return bytes.toString("utf8");
}

test("receipts omit identities, notes, account and project names in both languages and preserve audit warnings",async()=>{
  for(const format of ["pdf","xlsx"]){
    for(const locale of ["es","en"]){
      const text=await contents(closureFile(closure,context,locale,format),format);
      for(const marker of [closure.id,closure.date,"2024-03-01","23:01:09","GMT-05:00","USD","16.00","15.50","-0.50",
        "10.24","-5.30","13.00","43.00","1.00","8.90",locale==="es"?"Tardío":"Late",
        locale==="es"?"puede estar incompleto":"may be incomplete",locale==="es"?"posteriores al cierre":"after closing"]){
        assert.ok(text.includes(marker),marker);
      }
      assert.doesNotMatch(text,/PRIVATE_|<f>/);
    }
  }
});

test("shift owner and cashier obtain the same scope, while internal transfers affect only cash accounts",async()=>{
  const cashier={...context,role:"cashier"};
  for(const format of ["xlsx","pdf"]){
    const manager=await contents(closureFile(closure,context,"es",format,"shift"),format);
    const self=await contents(closureFile(closure,cashier,"es",format),format);
    assert.match(manager,/Cierre de turno/);
    assert.match(self,/Cierre de turno/);
    assert.doesNotMatch(self,/Traslados internos|PRIVATE_/);
    const account={...closure,accountId:"PRIVATE_ACCOUNT",accountName:"PRIVATE_USER",internalCashNetMinor:"-250",
      expectedCashMinor:"1350",differenceMinor:"200",isComplete:true,unspecifiedCount:0,laterEntries:0,lateReason:null,
      id:"PRIVATE_LEGACY"};
    const receipt=await contents(closureFile(account,cashier,"es",format),format);
    for(const marker of ["Cierre de caja","Traslados internos","-2.50","13.50","2.00","A tiempo"]) assert.ok(receipt.includes(marker));
    assert.doesNotMatch(receipt,/PRIVATE_|Advertencia/);
    assert.match(await contents(closureFile(closure,context,"es",format),format),/Cierre del proyecto/);
  }
});

test("both files preserve 0, 2, 3 and 4 decimal places, signed differences and large integer precision",async()=>{
  for(const [currency,expected] of [["JPY","-50"],["USD","-0.50"],["KWD","-0.050"],["CLF","-0.0050"]]){
    for(const format of ["pdf","xlsx"]){
      const text=await contents(closureFile({...closure,currency},{...context,currency},"en",format),format);
      assert.ok(text.includes(format==="xlsx"?"<v>"+expected+"</v>":expected));
    }
  }
  const big={...closure,transferNetMinor:"9007199254740993"};
  const xml=await contents(closureFile(big,context,"en","xlsx"),"xlsx");
  assert.ok(xml.includes("90071992547409.93</t>"));
  assert.doesNotMatch(xml,/<v>90071992547409.93<\/v>/);
});

test("reject corrupted totals, malformed amounts, wrong currency, inaccessible and ambiguous scopes",()=>{
  assert.deepEqual(closureActions(null,context,"es"),[]);
  assert.deepEqual(closureActions(closure,{...context,role:"reader"},"es"),[]);
  for(const patch of [{date:"2024-02-30"},{closedAt:0},{openingCashMinor:"-1"},{countedCashMinor:"-2"},
    {differenceMinor:"50"},{internalCashNetMinor:"1"},{expectedCashMinor:"1500"},{transferNetMinor:"1.23"},
    {currency:"MXN"},{isComplete:true},{unspecifiedCount:-1},{laterEntries:0.5},{depositNetMinor:null}]){
    assert.throws(()=>closureFile({...closure,...patch},context,"es","pdf"));
  }
  assert.throws(()=>closureFile(closure,{...context,role:"cashier"},"en","xlsx","book"));
  assert.throws(()=>closureFile(closure,context,"es","pdf","account"));
  assert.throws(()=>closureFile({...closure,accountId:"x"},context,"es","pdf","shift"));
  assert.throws(()=>closureFile(closure,context,"es","csv"));
});
