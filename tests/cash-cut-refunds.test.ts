import {test} from "node:test";
import assert from "node:assert/strict";
const {loadCashCutRange,buildCashCutFile,buildCashCutShareFile}=await import("../public/cash-cut.js" as string);
const start="2023-12-31",end="2024-02-29";
const methods=["cash","transfer","deposit","credit_card","debit_card","other"];
function visits(reversal:boolean){
  return [0,2,4].map(i=>{
    const date=reversal?end:start;
    const value=(n:number)=>({amountMinor:String(n),signedMinor:String(reversal?-n:n)});
    return {id:"PRIVATE"+(reversal?"R":"A")+i,originalId:"PRIVATEA"+i,
      date,recordedAt:Date.parse(date)+i,currency:"USD",isReversal:reversal,isReversed:true,
      ...value((2*i+3)*100),
      payments:[i,i+1].map(j=>({method:methods[j],...value((j+1)*100)}))};
  });
}
type Visit=ReturnType<typeof visits>[number];
function read(rows:Visit[],from=start){
  return loadCashCutRange(from,end,async(range:{from:string,to:string})=>{
    const between=(date:string)=>range.from<=date&&date<=range.to;
    return {...range,project:"PRIVATEPROJECT",account:"Desk",timeZone:"UTC",today:end,
      generatedAt:"2024-03-01T00:00:00Z",financeMovements:[],attendances:rows.filter(row=>between(row.date)),
      days:[start,end].filter(between).map(date=>{
        const sign=date===start?1:-1;
        return {date,attentions:date===start?3:0,closureId:"PRIVATE"+date,closedAt:Date.parse(date)+500,
          currency:"USD",cash:String(100*sign),transfer:String(200*sign),deposit:String(300*sign),
          creditCard:String(400*sign),debitCard:String(500*sign),other:String(600*sign),
          legacyCard:String(777*sign),internal:"0",opening:"1000",expected:String(1000+100*sign),
          counted:String(1000+100*sign),difference:"0"};
      })};
  },new AbortController().signal);
}
const contains=(pdf:string,phrase:string)=>pdf.includes(Buffer.from(phrase,"latin1").toString("hex"));
for(const lang of ["es","en"]){
  test("cross-year mixed payment refunds, identical downloads and shares · "+lang,async()=>{
    const es=lang==="es";
    const report=await read([...visits(false),...visits(true)]);
    const refundOnly=new Set([end]);
    const internal=await buildCashCutFile(report,lang,"pdf").text();
    const shared=await buildCashCutShareFile(report,lang).text();
    const refunds=await buildCashCutShareFile(report,lang,refundOnly).text();
    const labels=es?["Efectivo","Transferencia","Depósito bancario","Tarjeta de crédito","Tarjeta de débito","Otro"]:
      ["Cash","Transfer","Bank deposit","Credit card","Debit card","Other"];
    for(const [i,label] of labels.entries()){
      const negative=label+": -"+(i+1)+".00 USD";
      for(const pdf of [shared,internal,refunds])assert.ok(contains(pdf,negative),negative);
      const positive=label+": "+(i+1)+".00 USD";
      for(const pdf of [shared,internal])assert.ok(contains(pdf,positive),positive);
      assert.ok(!contains(refunds,positive));
    }
    assert.ok(contains(internal,es?"Reversos: 3":"Reversals: 3"));
    assert.ok(contains(internal,es?"Detalle de atenciones pagadas (3)":"Paid visit details (3)"));
    assert.ok(contains(internal,es?"Tarjeta sin especificar neta: -7.77 USD":"Net unspecified cards: -7.77 USD"));
    assert.ok(contains(refunds,es?"Reverso de atención 1":"Visit reversal 1"));
    assert.ok(!contains(refunds,es?"Atención 1":"Visit 1"));
    assert.equal(shared,internal);
    assert.equal(refunds,await buildCashCutFile(report,lang,"pdf",refundOnly).text());
    assert.ok(contains(refunds,"-7.77"));
    assert.ok(contains(refunds,"PRIVATER0"));
    const excel=await buildCashCutFile(report,lang,"xlsx",refundOnly).text();
    assert.match(excel,/<c r="S2" s="\d+"><v>-7.77<\/v>/);
    for(const [i,column] of [..."FGHIJK"].entries()){
      const row=2+Math.floor(i/2);
      assert.ok(excel.replace(/ s="\d+"/g,"").includes('<c r="'+column+row+'"><v>-'+(i+1)+'.00</v>'));
    }
  });
}
test("a reversal may stand alone, but stale or conflicting pairs cannot be merged across segments",async()=>{
  const outside=await read(visits(true),end);
  assert.equal(outside.attendances.length,3);
  const stale=visits(false);
  stale[0].isReversed=false;
  const altered=visits(true);
  altered[0].payments[0].method="deposit";
  const refunds=visits(true);
  const duplicate={...refunds[0],id:"SECOND"};
  const orphan={...refunds[0],originalId:""};
  const unsigned={...refunds[0],isReversed:false};
  for(const rows of [[...stale,...refunds],[...visits(false),...altered],[...refunds,duplicate],[orphan],[unsigned]]){
    await assert.rejects(read(rows),/INCONSISTENT_REVERSAL/);
  }
});
