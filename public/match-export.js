import {buildTableXlsx,decimalAmount} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";

const labels={
  es:{
    title:"Conciliación",summary:"Resumen",project:"Proyecto",issuer:"Emisor",count:"Operaciones",net:"Neto importado",
    headings:["Fecha","Comprobante","Evento","Tipo","Estado","Asiento","Método","Moneda","Importe de línea"],
    paid:"Cobro",refunded:"Devolución",matched:"Vinculado",unmatched:"Sin vincular",
    unlinked:"Vínculo retirado",reversed:"Asiento revertido",cash:"Efectivo",transfer:"Transferencia",
    deposit:"Depósito",credit_card:"Tarjeta de crédito",debit_card:"Tarjeta de débito",card:"Tarjeta",other:"Otro"
  },
  en:{
    title:"Payment matching",summary:"Summary",project:"Project",issuer:"Issuer",count:"Transactions",net:"Net imported",
    headings:["Date","Invoice","Event","Type","Status","Journal entry","Method","Currency","Line amount"],
    paid:"Payment",refunded:"Refund",matched:"Linked",unmatched:"Not linked",
    unlinked:"Unlinked",reversed:"Reversed entry",cash:"Cash",transfer:"Transfer",
    deposit:"Deposit",credit_card:"Credit card",debit_card:"Debit card",card:"Card",other:"Other"
  }
};
const methods=new Set(["cash","transfer","deposit","credit_card","debit_card","card","other"]);
const states=["matched","unmatched","unlinked","reversed"];
function check(valid){
  if(!valid) throw Error("INVALID_MATCHES");
}
function amount(value){
  check(typeof value==="string" && /^[1-9]\d{0,12}$/.test(value) && BigInt(value)<=1_000_000_000_000n);
  return BigInt(value);
}

// Fetch from the first page regardless of the page currently displayed.
// Project each line immediately, retaining no notes, accounts or suggested entries.
export async function matchFile({date,currency,bookName,issuerTaxId},language,readPage){
  const w=labels[language];
  check(w && typeof bookName==="string" && typeof issuerTaxId==="string" && issuerTaxId &&
    /^[1-9]\d{3}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
    new Date(date).toISOString().slice(0,10)===date);
  const decimalPlaces=currencyDigits(currency);
  const money=value=>({decimal:decimalAmount(value,currency)});
  const rows=[w.headings],linked=new Set();
  const totals=new Map(states.map(state=>[state,{paid:0n,refunded:0n}]));
  let holderId,offset=0,previous="",paid=0n,refunded=0n;
  while(true){
    const page=await readPage(offset);
    check(page?.currency===currency && page.date===date && page.issuerTaxId===issuerTaxId);
    if(!offset) holderId=page.holderId;
    check(typeof holderId==="string" && holderId && holderId===page.holderId);
    const {events,nextOffset}=page;
    check(Array.isArray(events) && events.length<=500 && offset+events.length<=500 && (nextOffset===null ||
      (events.length===10 && nextOffset===offset+10)));
    if(!events.length && !offset) throw Error("MATCH_EMPTY");
    check(events.length);
    for(const event of events){
      // Server orders by unique ASCII event id. Reject duplicates and offset drift.
      check(event && typeof event.eventId==="string" && event.eventId>previous && event.date===date &&
        typeof event.number==="string" && event.number && states.includes(event.state) &&
        ["paid","refunded"].includes(event.kind) && Array.isArray(event.lines) &&
        event.lines.length>0 && event.lines.length<=10);
      previous=event.eventId;
      if(event.state==="matched" || event.state==="reversed"){
        check(typeof event.entryId==="string" && event.entryId && !linked.has(event.entryId));
        linked.add(event.entryId);
      }else check(event.entryId==null);
      const used=new Set();
      let sum=0n;
      for(const line of event.lines){
        check(line && methods.has(line.method) && !used.has(line.method));
        used.add(line.method);
        const value=amount(line.amountMinor);
        sum+=value;
        rows.push([date,event.number,event.eventId,w[event.kind],w[event.state],
          event.entryId??"",w[line.method],currency,money(value)]);
      }
      check(sum===amount(event.amountMinor));
      totals.get(event.state)[event.kind]+=sum;
      if(event.kind==="paid") paid+=sum;
      else refunded+=sum;
    }
    offset+=events.length;
    if(nextOffset===null) break;
    if(offset>=500) throw Error("MATCH_LIMIT");
  }
  return buildTableXlsx(rows,{
    name:w.title,columns:w.headings.length,freeze:true,decimalPlaces,widths:[16,28,40,18,27,42,24,14,24],
    summary:{name:w.summary,rows:[
      [w.project,bookName],[w.issuer,issuerTaxId],[w.headings[0],date],[w.count,String(offset)],
      [w.headings[7],w.paid,w.refunded,w.net],[currency,money(paid),money(refunded),money(paid-refunded)],
      [w.headings[4],w.paid,w.refunded,w.net],
      ...states.map(state=>{
        const t=totals.get(state);
        return [w[state],money(t.paid),money(t.refunded),money(t.paid-t.refunded)];
      })
    ]}
  });
}
