import {apiFetch} from "./diagnostic-log.js";
import {loadAccountPages} from "./book-pages.js";
import {decimalAmount,buildTablePdf,buildTableXlsx,save} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";

const labels={
  es:{
    title:"Estado de cuenta",account:"Caja o banco",from:"Desde",to:"Hasta",run:"Consultar movimientos",archived:"Archivada",
    help:"Incluye cobros, pagos, transferencias y financiación de esta cuenta. El saldo inicial acumula los movimientos anteriores.",
    header:["Fecha","Movimiento","Detalle","Método","Entradas","Salidas","Saldo","Referencia"],
    change_hold:"Cambio por devolver",change_apply:"Saldo aplicado",change_refund:"Cambio entregado",change_undo:"Reverso de cambio",
    entry:"Diario",income:"Ingreso",expense:"Gasto",transfer_in:"Traslado recibido",transfer_out:"Traslado enviado",
    disbursement:"Desembolso",payment:"Cuota",reversal:"Reverso",cash:"Efectivo",transfer:"Transferencia",deposit:"Depósito",
    credit_card:"Tarjeta de crédito",debit_card:"Tarjeta de débito",card:"Tarjeta",other:"Otro",unspecified:"Sin especificar",
    openingMinor:"Saldo inicial",inflowMinor:"Entradas",outflowMinor:"Salidas",netMinor:"Variación",closingMinor:"Saldo final",
    statementOpeningMinor:"Inicio en extracto",statementClosingMinor:"Final en extracto",openingDifferenceMinor:"Diferencia inicial",
    closingDifferenceMinor:"Diferencia final",originalVarianceMinor:"Diferencia neta al conciliar",varianceMinor:"Diferencia neta actual",
    laterMovements:"Apuntes posteriores al cierre",comparison:"Conciliación del mismo período · extracto menos diario",
    none:"Sin conciliación para este intervalo exacto.",empty:"Sin movimientos en el período.",noAccounts:"No hay cajas ni bancos.",
    loading:"Consultando…",error:"No se pudo verificar el estado de cuenta. Vuelve a consultar.",
    STATEMENT_CAPACITY:"Demasiados movimientos para una consulta completa. Selecciona un período más corto o anterior.",
    INVALID_DATE_RANGE:"Selecciona entre 1 y 366 días.",project:"Espacio",currency:"Moneda",summary:"Resumen",lines:"Movimientos"
  },
  en:{
    title:"Account statement",account:"Cash or bank",from:"From",to:"Through",run:"View transactions",archived:"Archived",
    help:"Includes receipts, payments, transfers and financing for this account. Opening balance includes all earlier activity.",
    header:["Date","Transaction","Detail","Method","Inflow","Outflow","Balance","Reference"],
    change_hold:"Change owed",change_apply:"Credit applied",change_refund:"Change returned",change_undo:"Change reversed",
    entry:"Journal",income:"Income",expense:"Expense",transfer_in:"Transfer in",transfer_out:"Transfer out",
    disbursement:"Disbursement",payment:"Installment",reversal:"Reversal",cash:"Cash",transfer:"Transfer",deposit:"Deposit",
    credit_card:"Credit card",debit_card:"Debit card",card:"Card",other:"Other",unspecified:"Unspecified",
    openingMinor:"Opening balance",inflowMinor:"Inflow",outflowMinor:"Outflow",netMinor:"Net change",closingMinor:"Closing balance",
    statementOpeningMinor:"Bank opening",statementClosingMinor:"Bank closing",openingDifferenceMinor:"Opening difference",
    closingDifferenceMinor:"Closing difference",originalVarianceMinor:"Net difference at reconciliation",varianceMinor:"Current net difference",
    laterMovements:"Postings recorded after reconciliation",comparison:"Same-period reconciliation · bank minus journal",
    none:"No reconciliation for this exact period.",empty:"No movements during this period.",noAccounts:"No cash or bank accounts.",
    loading:"Loading…",error:"Could not verify this statement. Please try again.",
    STATEMENT_CAPACITY:"Too many transactions for a complete statement. Select a shorter or earlier period.",
    INVALID_DATE_RANGE:"Select 1 to 366 days.",project:"Workspace",currency:"Currency",summary:"Summary",lines:"Transactions"
  }
};
const summaryKeys=["openingMinor","inflowMinor","outflowMinor","netMinor","closingMinor"];
const comparisons=["statementOpeningMinor","statementClosingMinor","openingDifferenceMinor","closingDifferenceMinor","originalVarianceMinor","varianceMinor"];
const operations={change:["change_hold","change_apply","change_refund","change_undo"],entry:["income","expense"],finance:["payment","disbursement"],transfer:["transfer_in","transfer_out"]};

export function checkStatement(data,scope){
  const valid=value=>{if(!value) throw Error("STATEMENT_MISMATCH");};
  const minor=value=>{
    valid(typeof value==="string" && /^-?(?:0|[1-9]\d*)$/.test(value));
    return BigInt(value);
  };
  for(const key of ["bookId","accountId","currency","from","to"]) valid(data[key]===scope[key]);
  valid(Array.isArray(data.lines)&&data.lines.length<=500);
  let total=minor(data.openingMinor),inflow=0n,outflow=0n,day=data.from;
  const ids=new Set();
  for(const line of data.lines){
    const id=JSON.stringify([line.sourceKind,line.sourceId,line.ordinal]);
    valid(Object.hasOwn(operations,line.sourceKind)&&operations[line.sourceKind].includes(line.operation));
    valid(line.sourceId && Number.isSafeInteger(line.ordinal) && !ids.has(id));
    ids.add(id);
    valid(line.effectiveDate>=day && line.effectiveDate<=data.to);
    day=line.effectiveDate;
    const change=minor(line.signedMinor);
    valid(change!==0n);
    if(change>0n) inflow+=change;
    else outflow-=change;
    total+=change;
    valid(total===minor(line.balanceMinor));
  }
  valid(total===minor(data.closingMinor)&&inflow===minor(data.inflowMinor)&&outflow===minor(data.outflowMinor));
  valid(inflow-outflow===minor(data.netMinor));
  const r=data.reconciliation;
  if(r){
    comparisons.forEach(k=>minor(r[k]));
    valid(Number.isSafeInteger(r.laterMovements)&&r.laterMovements>=0&&r.laterMovements<=data.lines.length);
    valid(minor(r.statementOpeningMinor)-minor(data.openingMinor)===minor(r.openingDifferenceMinor));
    valid(minor(r.statementClosingMinor)-total===minor(r.closingDifferenceMinor));
    valid(minor(r.closingDifferenceMinor)-minor(r.openingDifferenceMinor)===minor(r.varianceMinor));
  }
  return data;
}

function values(data,w,money){
  const summary=[[w.project,data.bookName],[w.account,data.accountName],[w.currency,data.currency],[w.from,data.from,w.to,data.to],
    ...summaryKeys.map(k=>[w[k],money(data[k])])];
  const r=data.reconciliation;
  if(r) summary.push([w.comparison],...comparisons.map(k=>[w[k],money(r[k])]),[w.laterMovements,String(r.laterMovements)]);
  else summary.push([w.none]);
  const rows=data.lines.map(line=>{
    const change=BigInt(line.signedMinor);
    return [line.effectiveDate,(line.reversalOf?w.reversal+" · ":"")+w[line.operation],line.description,
      w[line.method]??w.unspecified,change>0n?money(line.signedMinor):"",change<0n?money(String(-change)):"",
      money(line.balanceMinor),line.sourceId+(line.ordinal?"/"+line.ordinal:"")];
  });
  return {summary,rows};
}

export function statementFile(data,scope,language,format){
  checkStatement(data,scope);
  const w=labels[language];
  const {summary,rows}=values(data,w,value=>({decimal:decimalAmount(value,data.currency)}));
  if(format==="xlsx") return buildTableXlsx([w.header,...rows],{name:w.lines,columns:8,freeze:true,
    widths:[16,26,36,26,22,22,22,44],decimalPlaces:currencyDigits(data.currency),summary:{name:w.summary,rows:summary}});
  return buildTablePdf(w.title,summary,{repeat:summary.slice(0,4),groups:rows.map(row=>[
    row.slice(0,4),[w.header[4],row[4],w.header[5],row[5],w.header[6],row[6]],[w.header[7],row[7]]
  ])});
}

const node=(tag,value="")=>Object.assign(document.createElement(tag),{textContent:value});
export function createStatement(locale,route,formatAmount){
  const panel=document.querySelector("#account-statement");
  const title=panel.querySelector("summary"),hint=node("p"),form=node("form"),account=node("select");
  const from=node("input"),to=node("input"),run=node("button"),status=node("output"),actions=node("div"),output=node("div");
  const controls=[account,from,to].map(control=>{
    const label=node("label"),span=node("span");
    control.required=true;
    label.append(span,control);
    form.append(label);
    return span;
  });
  account.name="account";
  from.name="from";
  to.name="to";
  from.type=to.type="date";
  run.type="submit";
  actions.className="trial-actions";
  form.append(run);
  panel.append(hint,form,status,actions,output);
  let book,language,w,version=0,report,scope,accounts=[],message;
  for(const type of ["xlsx","pdf"]){
    const button=node("button",type==="xlsx"?"Excel":"PDF");
    button.type="button";
    button.onclick=()=>{
      if(!report || !scope) return;
      try{
        save(statementFile(report,scope,language,type),"estado-"+scope.from+"-"+scope.to+"."+type);
      }catch{clear();status.textContent=w.error;}
    };
    actions.append(button);
  }
  function clear(){
    version++;
    report=scope=message=undefined;
    actions.hidden=true;
    status.textContent="";
    output.replaceChildren();
    run.disabled=!accounts.length;
  }
  function render(){
    language=locale();
    w=labels[language];
    title.textContent=w.title;
    hint.textContent=w.help;
    controls.forEach((el,i)=>el.textContent=[w.account,w.from,w.to][i]);
    run.textContent=w.run;
    status.textContent=message?w[message]:"";
    actions.hidden=!report;
    output.replaceChildren();
    if(!report) return;
    const {summary,rows}=values(report,w,value=>formatAmount(value,language,report.currency));
    const totals=node("div");
    totals.className="totals";
    for(const [label,value] of summary.slice(4)){
      const line=node("p",label);
      if(value!==undefined) line.append(node("strong",value));
      totals.append(line);
    }
    output.append(totals);
    if(!rows.length){output.append(node("p",w.empty));return;}
    const scroll=node("div"),table=node("table");
    scroll.tabIndex=0;
    scroll.className="table-scroll";
    scroll.setAttribute("role","region");
    scroll.setAttribute("aria-label",w.lines);
    table.append(node("caption",[report.accountName,report.currency,report.from,report.to].join(" · ")));
    const head=table.createTHead().insertRow(),body=table.createTBody();
    for(const label of w.header) head.append(Object.assign(node("th",label),{scope:"col"}));
    for(const cells of rows){
      const row=body.insertRow();
      for(const value of cells) row.append(node("td",value));
    }
    scroll.append(table);
    output.append(scroll);
  }
  function fill(){
    const selected=account.value;
    account.replaceChildren(...accounts.map(a=>new Option(a.name+(a.archivedAt?" · "+w.archived:""),a.id)));
    if(accounts.some(a=>a.id===selected)) account.value=selected;
  }
  async function populate(){
    clear();
    if(!book || panel.hidden || !panel.open) return;
    const turn=version;
    account.disabled=run.disabled=true;
    message="loading";
    render();
    try{
      const data=await loadAccountPages(route("accounts",{includeArchived:true}),apiFetch);
      if(turn!==version) return;
      accounts=data.accounts.filter(a=>a.kind==="cash");
      fill();
      message=accounts.length?undefined:"noAccounts";
    }catch{if(turn===version) message="error";}
    finally{
      if(turn===version){
        account.disabled=run.disabled=!accounts.length;
        render();
      }
    }
  }
  panel.addEventListener("toggle",()=>{if(panel.open) void populate();else clear();});
  form.addEventListener("input",()=>{if(!account.disabled)clear();});
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    if(!book || panel.hidden || !account.value || account.disabled) return;
    clear();
    const turn=version;
    const params={from:from.value,to:to.value};
    const requested={...params,bookId:book.id,accountId:account.value,currency:book.currency};
    run.disabled=true;
    message="loading";
    render();
    try{
      const response=await apiFetch(route("accounts/"+encodeURIComponent(account.value)+"/statement",params),{cache:"no-store"});
      const data=await response.json();
      if(turn!==version) return;
      if(!response.ok) throw Error(data.code);
      report=checkStatement(data,requested);
      scope=requested;
      message=undefined;
    }catch(error){
      if(turn===version) message=["STATEMENT_CAPACITY","INVALID_DATE_RANGE"].includes(error.message)?error.message:"error";
    }finally{
      if(turn===version){run.disabled=false;render();}
    }
  });
  return {
    open(active,today){
      book=active;
      accounts=[];
      account.replaceChildren();
      panel.open=false;
      panel.hidden=!book || !["owner","administrator","reader"].includes(book.role);
      clear();
      from.value=today?today.slice(0,8)+"01":"";
      to.value=today??"";
      render();
    },
    render(){if(language!==locale()){render();fill();}},
    refresh(){if(panel.open && !panel.hidden) clear();}
  };
}
