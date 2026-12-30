import {apiFetch} from "./diagnostic-log.js";
import {buildTableXlsx,buildTablePdf,decimalAmount,save} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";
const texts={
  es:{
    title:"Balance de comprobación",from:"Desde",to:"Hasta",run:"Comprobar saldos",total:"Total",archive:"Archivada",
    info:"Diario registrado, sin previsiones ni contratos sin movimientos. El saldo inicial acumula los movimientos anteriores. Un signo negativo indica saldo acreedor. No incluye cierres de ejercicio ni ajustes fiscales.",
    columns:["Cuenta","Clase","Inicial","Debe","Haber","Saldo deudor","Saldo acreedor"],
    asset:"Capital por cobrar",cash:"Caja o banco",income:"Ingreso",expense:"Gasto",liability:"Pasivo",equity:"Patrimonio",
    loading:"Comprobando…",error:"No se pudo comprobar el período. Revisa las fechas y vuelve a intentarlo.",
    TRIAL_IMBALANCE:"Las partidas no cuadran. Revisa el diario antes de emitir un informe.",
    TRIAL_CAPACITY:"El libro supera el límite de comprobación local. No se mostrarán cifras parciales.",
    ok:"Debe y haber coinciden.",empty:"El libro no tiene movimientos hasta esa fecha.",exportError:"No se pudo crear el archivo.",
    range:"Selecciona de 1 a 366 días.",sheet:"Comprobación",meta:"Período",currency:"Moneda",book:"Espacio"
  },
  en:{
    title:"Trial balance",from:"From",to:"Through",run:"Check balances",total:"Total",archive:"Archived",
    info:"Posted journal only, excluding forecasts and contracts without activity. Opening includes previous activity. Negative opening amounts indicate credits. Excludes year-end closing and tax adjustments.",
    columns:["Account","Type","Opening","Debit","Credit","Closing debit","Closing credit"],
    asset:"Loan receivable",cash:"Cash or bank",income:"Income",expense:"Expense",liability:"Liability",equity:"Equity",
    loading:"Checking…",error:"Could not check this period. Verify the dates and try again.",
    TRIAL_IMBALANCE:"Unbalanced postings. Check the journal before issuing a report.",
    TRIAL_CAPACITY:"This book exceeds the report limit. Partial figures are unavailable.",
    ok:"Debits and credits match.",empty:"No journal activity through this date.",exportError:"Could not create the file.",
    range:"Select 1 to 366 days.",sheet:"Trial balance",meta:"Period",currency:"Currency",book:"Workspace"
  }
};
const fields=["openingMinor","debitMinor","creditMinor","closingDebitMinor","closingCreditMinor"];
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});

export function checkTrial(report) {
  if(!Array.isArray(report.rows) || report.rows.length>500 || !report.totals) throw Error("TRIAL_IMBALANCE");
  const seen=new Set(), sums=fields.map(()=>0n);
  for(const row of report.rows) {
    if(!row.id || seen.has(row.id)) throw Error("TRIAL_IMBALANCE");
    seen.add(row.id);
    const [opening,dr,cr,endDr,endCr]=fields.map((key,i)=>{
      if(typeof row[key]!=="string" || !/^-?\d{1,20}$/.test(row[key])) throw Error("TRIAL_IMBALANCE");
      const value=BigInt(row[key]);
      if(i>0 && value<0n) throw Error("TRIAL_IMBALANCE");
      sums[i]+=value;
      return value;
    });
    if((endDr && endCr) || opening+dr-cr!==endDr-endCr) throw Error("TRIAL_IMBALANCE");
  }
  if(sums[0] || sums[1]!==sums[2] || sums[3]!==sums[4] ||
    fields.some((key,i)=>String(sums[i])!==report.totals[key])) throw Error("TRIAL_IMBALANCE");
  return report;
}

function matrix(data,w,format) {
  return [w.columns,...data.rows.map(row=>[
    row.name+(row.archived?" · "+w.archive:""),w[row.kind],...fields.map(key=>format(row[key]))
  ]),[w.total,"",...fields.map(key=>format(data.totals[key]))]];
}
export function trialFile(data,language,type) {
  checkTrial(data);
  const w=texts[language];
  const table=matrix(data,w,value=>({decimal:decimalAmount(value,data.currency)}));
  const summary=[[w.book,data.bookName],[w.meta,data.from+" / "+data.to],[w.currency,data.currency],[w.info]];
  return type==="xlsx" ? buildTableXlsx(table,{columns:7,widths:[35,20,22,22,22,22,22],
    name:w.sheet,freeze:true,totals:[table.length],decimalPlaces:currencyDigits(data.currency),summary:{name:w.meta,rows:summary}}):
    buildTablePdf(w.title,[...summary,{cells:table[0],kind:"heading"}],{landscape:true,
      repeat:summary.slice(0,3),groups:table.slice(1).map((cells,i)=>[
        {cells,kind:i===table.length-2?"total":i%2?"stripe":"plain"}
      ])});
}
export function createTrialBalance(locale,formatAmount,route) {
  const panel=document.querySelector("#trial-balance");
  const intro=node("p"),form=node("form"),submit=node("button"),status=node("p"),output=node("div"),actions=node("div");
  status.setAttribute("role","status");
  output.className="table-scroll";
  output.tabIndex=0;
  actions.className="trial-actions";
  let book,data,message,version=0;
  function date(name) {
    const label=node("label");
    const input=Object.assign(node("input"),{type:"date",name,required:true,min:"1000-01-01",max:"9999-12-31"});
    label.append(node("span"),input);
    form.append(label);
    return input;
  }
  const from=date("from"),to=date("to");
  form.append(submit);
  panel.append(intro,form,status,actions,output);
  for(const type of ["xlsx","pdf"]){
    const button=node("button",type==="xlsx"?"Excel":"PDF");
    button.type="button";
    button.onclick=()=>{
      if(!data) return;
      try {save(trialFile(data,locale(),type),"balance_"+data.from+"_"+data.to+"."+type);}
      catch {message="exportError";render();}
    };
    actions.append(button);
  }
  function render() {
    const w=texts[locale()];
    panel.querySelector("summary").textContent=w.title;
    intro.textContent=w.info;
    submit.textContent=w.run;
    submit.disabled=message==="loading";
    for(const field of [from,to]) field.previousElementSibling.textContent=w[field.name];
    status.textContent=w[message]??"";
    actions.hidden=output.hidden=!data?.rows.length;
    output.replaceChildren();
    if(output.hidden) return;
    const table=node("table"),body=node("tbody");
    table.append(node("caption",data.bookName+" · "+data.currency+" · "+data.from+" / "+data.to),body);
    const rows=matrix(data,w,value=>formatAmount(value,locale(),data.currency));
    rows.forEach((values,i)=>{
      const tr=node("tr");
      values.forEach((value,j)=>{
        const cell=node(!i||!j?"th":"td",value);
        if(cell.tagName==="TH") cell.scope=i?"row":"col";
        tr.append(cell);
      });
      body.append(tr);
    });
    output.append(table);
  }
  function clear(){version++;data=message=undefined;render();}
  form.oninput=clear;
  form.onsubmit=async event=>{
    event.preventDefault();
    if(panel.hidden || !book || message==="loading") return;
    const params={from:from.value,to:to.value};
    const id=++version;
    data=undefined;
    const span=Date.parse(params.to)-Date.parse(params.from);
    if(!Number.isFinite(span) || span<0 || span>365*86400000){message="range";render();return;}
    message="loading";render();
    try {
      const response=await apiFetch(route("trial-balance",params));
      const result=await response.json();
      if(version!==id) return;
      if(!response.ok) throw Error(result.code);
      if(result.from!==params.from || result.to!==params.to || result.currency!==book.currency) throw Error();
      data=checkTrial(result);
      message=data.rows.length?"ok":"empty";
    }catch(error){
      if(version!==id) return;
      message=["TRIAL_CAPACITY","TRIAL_IMBALANCE"].includes(error.message)?error.message:"error";
    }
    render();
  };
  return {render,refresh:clear,open(next,today){
    book=next;
    panel.hidden=!book || book.role==="cashier";
    panel.open=false;
    from.value=today?today.slice(0,8)+"01":"";
    to.value=today??"";
    clear();
  }};
}
