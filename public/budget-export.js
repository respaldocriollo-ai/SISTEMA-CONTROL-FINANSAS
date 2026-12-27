import {buildTablePdf,buildTableXlsx,decimalAmount,printablePdfText} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";

export function summarizeBudget(categories) {
  let allocated = 0n, tracking = 0n, uncovered = 0n, exceeded = 0;
  const rows = categories.map(row=>{
    const spent = BigInt(row.spentMinor);
    const limit = row.limitMinor===null ? null : BigInt(row.limitMinor);
    if (limit===null) uncovered += spent;
    else {
      allocated += limit;
      tracking += spent;
      if (spent>limit) exceeded++;
    }
    const status = spent<0n ? "adjust" : limit===null ? "unassigned" :
      spent>limit ? "over" : spent===limit ? "equal" : "available";
    return {...row,status,difference:limit===null ? null : limit-spent};
  });
  return {allocated,tracking,uncovered,exceeded,rows};
}

const copy={
  es:{
    title:"Presupuesto mensual",summary:"Resumen",month:"Mes",space:"Espacio",currency:"Moneda",
    category:"Rubro",limit:"Límite",spent:"Gasto neto",remaining:"Remanente",excess:"Exceso",
    status:"Estado",archived:"Archivado",yes:"Sí",no:"No",unassigned:"Sin límite",over:"Excedido",
    available:"Disponible",equal:"Límite alcanzado",adjust:"Saldo por reversos",
    allocated:"Total asignado",tracking:"Gastos con límite",uncovered:"Gastos sin límite",
    alert:"Rubros por encima del límite",count:"Rubros sin límite",
    note:"El gasto incluye reversos. Se suman remanentes y excesos por separado, solo para rubros con límite.",
  },
  en:{
    title:"Monthly budget",summary:"Summary",month:"Month",space:"Workspace",currency:"Currency",
    category:"Category",limit:"Limit",spent:"Net spending",remaining:"Remaining",excess:"Over by",
    status:"Status",archived:"Archived",yes:"Yes",no:"No",unassigned:"No limit",over:"Over budget",
    available:"Available",equal:"Limit reached",adjust:"Net reversal credit",
    allocated:"Total allocated",tracking:"Spending with limits",uncovered:"Spending without limits",
    alert:"Categories over budget",count:"Categories without limits",
    note:"Spending includes reversals. Remaining amounts and overruns are totaled separately for capped categories only.",
  },
};

function check(value){
  if(!value) throw new Error("INVALID_BUDGET_REPORT");
}
function name(value){
  return typeof value==="string" && value.length<=160 && value.trim() && !/[\p{Cc}\p{Cs}]/u.test(value);
}

export function validateBudget(data,book,period){
  check(["owner","administrator","reader"].includes(book?.role) && name(book.name) &&
    typeof period==="string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(period) &&
    data?.month===period && data.currency===book.currency && Array.isArray(data.categories) && data.categories.length<=500);
  currencyDigits(book.currency);
  const seen=new Set();
  for(const row of data.categories){
    check(typeof row?.id==="string" && /^[\w-]{1,128}$/.test(row.id) && !seen.has(row.id) && name(row.name) &&
      (row.archivedAt===null || Number.isSafeInteger(row.archivedAt) && row.archivedAt>=0) &&
      Number.isSafeInteger(row.revision) && row.revision>=0 &&
      typeof row.spentMinor==="string" && /^(?:0|-?[1-9]\d{0,18})$/.test(row.spentMinor) &&
      BigInt.asIntN(64,BigInt(row.spentMinor))===BigInt(row.spentMinor) &&
      (row.limitMinor===null || row.revision>0 && typeof row.limitMinor==="string" &&
        /^[1-9]\d{0,12}$/.test(row.limitMinor) && BigInt(row.limitMinor)<=1_000_000_000_000n));
    seen.add(row.id);
  }
}

export function budgetFile(data,book,period,language,format){
  validateBudget(data,book,period);
  check(data.categories.length && ["es","en"].includes(language) && ["pdf","xlsx"].includes(format));
  const w=copy[language],currency=book.currency;
  const xlsx=format==="xlsx";
  const display=value=>xlsx?value:printablePdfText(value);
  const money=value=>{
    const decimal=decimalAmount(String(value),currency);
    if(xlsx) return {decimal};
    return language==="es"?decimal.replace(".",","):decimal;
  };
  const {rows,allocated,tracking,uncovered,exceeded}=summarizeBudget(data.categories);
  let remaining=0n,excess=0n,unlimited=0;
  const table=[[w.category,w.status,w.limit,w.spent,w.remaining,w.excess,w.archived,w.currency,w.month,w.space]];
  const groups=[];
  rows.forEach((row,index)=>{
    const capped=row.difference!==null;
    const left=capped && row.difference>0n ? row.difference : 0n;
    const over=capped && row.difference<0n ? -row.difference : 0n;
    remaining+=left;
    excess+=over;
    if(!capped) unlimited++;
    const state=w[row.status],archived=row.archivedAt!==null;
    if(xlsx){
      table.push([row.name,state,capped?money(row.limitMinor):"",money(row.spentMinor),
        capped?money(left):"",capped?money(over):"",archived?w.yes:w.no,currency,period,book.name]);
    }else{
      const header=[(index+1)+". "+display(row.name),state];
      if(archived) header.push(w.archived);
      const detail=[header,[w.spent,money(row.spentMinor),w.limit,capped?money(row.limitMinor):w.unassigned]];
      if(capped) detail.push([w.remaining,money(left),w.excess,money(over)]);
      groups.push(detail);
    }
  });
  check(allocated-tracking===remaining-excess);
  const heading=[[w.month,period,w.currency,currency]];
  const summary=[...heading,[w.space,display(book.name)],[w.allocated,money(allocated)],
    [w.spent,money(tracking+uncovered)],[w.tracking,money(tracking)],[w.uncovered,money(uncovered)],
    [w.remaining,money(remaining)],[w.excess,money(excess)],[w.alert,String(exceeded)],[w.count,String(unlimited)],[w.note]];
  return xlsx?buildTableXlsx(table,{name:w.title,columns:table[0].length,freeze:true,decimalPlaces:currencyDigits(currency),
    widths:[40,28,24,24,24,24,15,12,13,38],summary:{name:w.summary,rows:summary}}):
    buildTablePdf(w.title,summary,{repeat:heading,groups,lineWidth:52});
}
