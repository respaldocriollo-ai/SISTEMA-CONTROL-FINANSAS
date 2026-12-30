import {buildTablePdf,buildTableXlsx,decimalAmount,save} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";

const labels={
  es:{
    book:"Cierre del proyecto",account:"Cierre de caja",shift:"Cierre de turno",
    pdf:"Recibo PDF",xlsx:"Recibo Excel",error:"No se pudo verificar el recibo. Consulta el cierre de nuevo.",
    reference:"Referencia del cierre",date:"Fecha efectiva",recorded:"Registro real",currency:"Moneda",
    timing:"Registro",late:"Tardío",onTime:"A tiempo",section:"Concepto",
    openingCashMinor:"Efectivo inicial",cashNetMinor:"Efectivo neto",internalCashNetMinor:"Traslados internos netos",
    expectedCashMinor:"Efectivo esperado",countedCashMinor:"Efectivo contado",differenceMinor:"Diferencia (contado menos esperado)",
    transferNetMinor:"Transferencias netas",depositNetMinor:"Depósitos netos",creditCardNetMinor:"Tarjeta de crédito neta",
    debitCardNetMinor:"Tarjeta de débito neta",cardNetMinor:"Tarjeta sin tipo especificado, neto",otherNetMinor:"Otros medios netos",
    missing:"Pagos sin método",later:"Movimientos posteriores",warning:"Advertencia",
    incomplete:"El efectivo esperado puede estar incompleto.",
    changed:"Hay movimientos posteriores al cierre. Revisa el diario."
  },
  en:{
    book:"Whole project close",account:"Cash account close",shift:"Shift close",
    pdf:"PDF receipt",xlsx:"Excel receipt",error:"Could not verify the receipt. Load the saved close again.",
    reference:"Close reference",date:"Effective date",recorded:"Recorded at",currency:"Currency",
    timing:"Timing",late:"Late",onTime:"On time",section:"Item",
    openingCashMinor:"Opening cash",cashNetMinor:"Net cash",internalCashNetMinor:"Net internal transfers",
    expectedCashMinor:"Expected cash",countedCashMinor:"Counted cash",differenceMinor:"Difference (counted minus expected)",
    transferNetMinor:"Net transfers",depositNetMinor:"Net deposits",creditCardNetMinor:"Net credit card",
    debitCardNetMinor:"Net debit card",cardNetMinor:"Net card, type unspecified",otherNetMinor:"Other methods, net",
    missing:"Payments without a method",later:"Subsequent transactions",warning:"Warning",
    incomplete:"Expected cash may be incomplete.",
    changed:"Entries were added after closing. Check the journal."
  }
};

const methods=["transferNetMinor","depositNetMinor","creditCardNetMinor","debitCardNetMinor","cardNetMinor","otherNetMinor"];
const cash=["openingCashMinor","cashNetMinor","internalCashNetMinor","expectedCashMinor","countedCashMinor","differenceMinor"];
function check(ok){
  if(!ok) throw Error("INVALID_CLOSURE");
}
function scope(closure,book){
  return closure?.accountId?"account":book?.role==="cashier"?"shift":"book";
}

// Both exports use this allowlist. Do not copy project/account names, operators,
// notes, late reasons or any other user-entered text into a shareable receipt.
export function closureFile(closure,book,language,format,kind=scope(closure,book)){
  check(["es","en"].includes(language) && ["pdf","xlsx"].includes(format));
  check(closure && ["owner","administrator","cashier"].includes(book?.role) &&
    ["book","account","shift"].includes(kind) && (kind==="account")===Boolean(closure.accountId) &&
    (book.role!=="cashier" || kind!=="book") && closure.currency===book.currency);
  const digits=currencyDigits(book.currency);
  check(typeof closure.date==="string" && /^[1-9]\d{3}-\d\d-\d\d$/.test(closure.date) &&
    Number.isFinite(Date.parse(closure.date)) && new Date(closure.date).toISOString().slice(0,10)===closure.date);
  check(Number.isSafeInteger(closure.closedAt) && closure.closedAt>0 && typeof book.timeZone==="string" && book.timeZone);
  check([closure.unspecifiedCount,closure.laterEntries].every(n=>Number.isSafeInteger(n) && n>=0) &&
    closure.isComplete===(closure.unspecifiedCount===0));
  for(const key of [...cash,...methods]){
    check(typeof closure[key]==="string" && /^(?:0|-?[1-9]\d{0,19})$/.test(closure[key]));
  }
  const opening=BigInt(closure.openingCashMinor),counted=BigInt(closure.countedCashMinor);
  const internal=BigInt(closure.internalCashNetMinor);
  check(opening>=0n && opening<=1_000_000_000_000n && counted>=0n && counted<=1_000_000_000_000n &&
    (kind==="account" || internal===0n));
  const expected=opening+BigInt(closure.cashNetMinor)+internal;
  check(expected===BigInt(closure.expectedCashMinor) && counted-expected===BigInt(closure.differenceMinor));

  const w=labels[language],title=w[kind];
  const time=new Intl.DateTimeFormat("sv-SE",{timeZone:book.timeZone,year:"numeric",month:"2-digit",day:"2-digit",
    hour:"2-digit",minute:"2-digit",second:"2-digit",hourCycle:"h23",timeZoneName:"longOffset"}).format(closure.closedAt).replace("−","-");
  const rows=[[w.section,title],[w.date,closure.date],[w.recorded,time],
    [w.timing,closure.lateReason?w.late:w.onTime],[w.currency,book.currency]];
  // Only server UUIDs are suitable for sharing, never arbitrary legacy identifiers.
  if(typeof closure.id==="string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(closure.id))
    rows.push([w.reference,closure.id]);
  rows.push([language==="es"?"Cuadre del efectivo":"Cash reconciliation"]);
  for(const key of [...cash,...methods]){
    if(key===methods[0])rows.push([language==="es"?"Otros medios de pago":"Other payment methods"]);
    if(key==="internalCashNetMinor" && kind!=="account") continue;
    rows.push([w[key],{decimal:decimalAmount(closure[key],book.currency)}]);
  }
  rows.push([language==="es"?"Comprobaciones":"Checks"]);
  rows.push([w.missing,String(closure.unspecifiedCount)],[w.later,String(closure.laterEntries)]);
  if(!closure.isComplete) rows.push([w.warning,w.incomplete]);
  if(closure.laterEntries) rows.push([w.warning,w.changed]);
  const keys=[w.expectedCashMinor,w.countedCashMinor,w.differenceMinor];
  const metrics=keys.map((k,i)=>[k,rows.find(r=>r[0]===k)[1].decimal,i===2&&expected!==counted?"due":i?"total":"plain"]);
  const highlight=([k])=>k===w.warning||k===w.differenceMinor&&expected!==counted;
  return format==="pdf"?buildTablePdf(title,rows.slice(1).map((cells,i)=>({
    cells,kind:cells.length===1?"section":highlight(cells)?"due":keys.includes(cells[0])?"total":i%2?"stripe":"plain",
    weights:cells.length===1?[1]:[48,52]
  })),{metrics,badge:book.currency}):
    buildTableXlsx(rows,{name:title,columns:2,widths:[45,52],headers:[1],decimalPlaces:digits,
      emphasis:rows.flatMap((r,i)=>highlight(r)?[i+1]:[]),totals:rows.flatMap(([k],i)=>keys.includes(k)?[i+1]:[])});
}

export function closureActions(closure,book,language,kind=scope(closure,book)){
  if(!closure || !book || !["owner","administrator","cashier"].includes(book.role)) return [];
  const w=labels[language];
  const group=document.createElement("div"),status=document.createElement("span");
  group.setAttribute("role","group");
  group.setAttribute("aria-label",w[kind]);
  status.setAttribute("role","status");
  for(const format of ["pdf","xlsx"]){
    const control=document.createElement("button");
    control.type="button";
    control.dataset.receipt=format;
    control.textContent=w[format];
    control.onclick=()=>{
      status.textContent="";
      try{
        const file=closureFile(closure,book,language,format,kind);
        save(file,"finansas-"+kind+"-"+closure.date+"."+format);
      }catch{status.textContent=w.error;}
    };
    group.append(control," ");
  }
  group.append(status);
  return [group];
}
