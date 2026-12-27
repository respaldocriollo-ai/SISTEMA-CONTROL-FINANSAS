import {createFiscalPeriod} from "./fiscal-period.js";
import {createFiscalProfile} from "./fiscal-profile.js";
import {buildTablePdf,buildTableXlsx,decimalAmount,save} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";

const fields=["incomeMinor","expenseMinor","netMinor","issuedMinor","creditedMinor","voidedMinor","documentNetMinor","collectedMinor","refundedMinor"];
const settlementMethods=["cash","transfer","deposit","credit_card","debit_card","card","other","unclassified"];
const text={
  es:{
    title:"Ecuador · Revisión mensual por RUC",entity:"Titular",month:"Mes",run:"Preparar revisión",download:"Descargar Excel",pdfDownload:"Descargar PDF",
    guide:"Compara el diario con los documentos importados de todos los proyectos del titular. Los documentos se muestran aparte para evitar contar una venta dos veces.",
    notice:"Uso interno. No es un documento oficial ni una declaración. El RUC no se ha verificado con el SRI. Este archivo no calcula impuestos ni presenta declaraciones.",
    source:"Diario",docs:"Documentos",summary:"Revisión",project:"Proyecto",currency:"Moneda",count:"Emisiones",
    labels:["Ingresos","Gastos","Resultado","Emitido","Notas de crédito","Anulado","Neto documental","Cobros","Reembolsos"],
    archived:"Archivado",foreign:"Revisa las monedas distintas de USD por separado. No se aplicaron conversiones.",
    empty:"Este titular no tiene proyectos.",loading:"Preparando revisión…",error:"No se pudo comprobar el informe. Revisa el titular y vuelve a consultar.",
    RUC_REQUIRED:"Registra un RUC de 13 dígitos en Titulares jurídicos.",FISCAL_CAPACITY:"El volumen supera el límite de revisión. No se generaron cifras parciales.",
    FISCAL_SCOPE_CHANGED:"Hay comprobantes cuya asignación cambió. Revisa el historial del titular antes de continuar.",
    FISCAL_SETTLEMENT_CHANGED:"El desglose de cobros o devoluciones no coincide con sus importes. Revisa los comprobantes antes de exportar.",
    total:"Total",ready:"Revisión lista",status:"Estado",active:"Activo",books:"Proyectos",period:"Período",
    exportRefresh:"La autorización o las cifras cambiaron. Se retiró la revisión anterior; vuelve a prepararla antes de exportar.",
    rechecking:"Comprobando de nuevo autorización y cifras…",includeSettlement:"Incluir desglose por método de cobros y devoluciones documentales",
    settlementTitle:"Cobros y devoluciones documentales por método",settlementType:"Movimiento",method:"Método",amount:"Importe",
    settlementCaution:"El total por moneda ya incluye los proyectos; no sumes ambas filas de detalle.",
    collections:"Cobro",refunds:"Devolución",methodNames:{cash:"Efectivo",transfer:"Transferencia",deposit:"Depósito",
      credit_card:"Tarjeta de crédito",debit_card:"Tarjeta de débito",card:"Tarjeta",other:"Otro",unclassified:"Sin desglose (registro antiguo)"}
  },
  en:{
    title:"Ecuador · Monthly review by RUC",entity:"Legal entity",month:"Month",run:"Prepare review",download:"Download Excel",pdfDownload:"Download PDF",
    guide:"Compare the journal with imported documents from all projects for this entity. Documents are shown separately to avoid counting a sale twice.",
    notice:"For internal use. This is not an official document or tax return. The RUC has not been verified with the SRI. This file does not calculate taxes or submit returns.",
    source:"Journal",docs:"Documents",summary:"Review",project:"Project",currency:"Currency",count:"Issued invoices",
    labels:["Income","Expenses","Result","Issued","Credit notes","Voided","Net documents","Collections","Refunds"],
    archived:"Archived",foreign:"Review currencies other than USD separately. No conversions were applied.",
    empty:"This entity has no projects.",loading:"Preparing review…",error:"Could not verify the report. Check the legal entity and try again.",
    RUC_REQUIRED:"Enter a 13-digit RUC under Legal entities.",FISCAL_CAPACITY:"The review limit was exceeded. No partial figures were generated.",
    FISCAL_SCOPE_CHANGED:"Some documents have changed assignments. Review the legal entity history before continuing.",
    FISCAL_SETTLEMENT_CHANGED:"A collection or refund method split does not match its amount. Review the documents before exporting.",
    total:"Total",ready:"Review ready",status:"Status",active:"Active",books:"Projects",period:"Period",
    exportRefresh:"The authorization or figures changed. The old review was cleared; prepare it again before exporting.",
    rechecking:"Rechecking authorization and figures…",includeSettlement:"Include document collections and refunds by payment method",
    settlementTitle:"Document collections and refunds by method",settlementType:"Movement",method:"Method",amount:"Amount",
    settlementCaution:"The currency total already includes the project rows; do not add both levels together.",
    collections:"Collection",refunds:"Refund",methodNames:{cash:"Cash",transfer:"Transfer",deposit:"Deposit",
      credit_card:"Credit card",debit_card:"Debit card",card:"Card",other:"Other",unclassified:"Unclassified (legacy record)"}
  }
};

export function checkFiscal(data,entity,month) {
  const ensure=ok=>{if(!ok) throw Error("INVALID_WORKPAPER");};
  ensure(data?.month===month && data.reviewRequired===true && data.holder?.id===entity.id &&
    data.holder.country==="EC" && data.holder.taxIdentifier===entity.taxIdentifier &&
    /^\d{13}$/.test(data.holder.taxIdentifier) && Array.isArray(data.projects) && Array.isArray(data.totals));
  const ids=new Set(), sums=new Map();
  const readSettlement=(row,key,totalKey)=>{
    const raw=row[key]===undefined?[{method:"unclassified",amountMinor:row[totalKey]}]:row[key];
    ensure(Array.isArray(raw));
    const values=new Map();
    let total=0n;
    for(const item of raw){
      ensure(item && settlementMethods.includes(item.method) && !values.has(item.method) &&
        typeof item.amountMinor==="string" && /^(0|[1-9]\d*)$/.test(item.amountMinor));
      values.set(item.method,BigInt(item.amountMinor));
      total+=BigInt(item.amountMinor);
    }
    ensure(total===BigInt(row[totalKey]));
    return settlementMethods.map(method=>({method,amountMinor:String(values.get(method)??0n)}));
  };
  const verify=row=>{
    ensure(Number.isSafeInteger(row.invoiceCount) && row.invoiceCount>=0 && currencyDigits(row.currency)!==undefined);
    for(const key of fields) ensure(typeof row[key]==="string" && /^-?\d+$/.test(row[key]));
    ensure(BigInt(row.incomeMinor)-BigInt(row.expenseMinor)===BigInt(row.netMinor));
    ensure(BigInt(row.issuedMinor)-BigInt(row.creditedMinor)-BigInt(row.voidedMinor)===BigInt(row.documentNetMinor));
  };
  for(const row of data.projects){
    verify(row);
    ensure(row.bookId && !ids.has(row.bookId) && typeof row.bookName==="string");
    ids.add(row.bookId);
    const collected=readSettlement(row,"collectionsByMethod","collectedMinor");
    const refunded=readSettlement(row,"refundsByMethod","refundedMinor");
    const group=sums.get(row.currency)??{bookCount:0,invoiceCount:0,collectionsByMethod:new Map(),refundsByMethod:new Map()};
    group.bookCount++;
    group.invoiceCount+=row.invoiceCount;
    for(const key of fields) group[key]=(group[key]??0n)+BigInt(row[key]);
    for(const entry of collected) group.collectionsByMethod.set(entry.method,(group.collectionsByMethod.get(entry.method)??0n)+BigInt(entry.amountMinor));
    for(const entry of refunded) group.refundsByMethod.set(entry.method,(group.refundsByMethod.get(entry.method)??0n)+BigInt(entry.amountMinor));
    sums.set(row.currency,group);
  }
  for(const row of data.totals){
    verify(row);
    const group=sums.get(row.currency);
    ensure(group && group.bookCount===row.bookCount && group.invoiceCount===row.invoiceCount);
    for(const key of fields) ensure(group[key]===BigInt(row[key]));
    for(const [key,totalKey] of [["collectionsByMethod","collectedMinor"],["refundsByMethod","refundedMinor"]]){
      const values=readSettlement(row,key,totalKey);
      for(const entry of values) ensure((group[key].get(entry.method)??0n)===BigInt(entry.amountMinor));
    }
    sums.delete(row.currency);
  }
  ensure(sums.size===0);
  return data;
}

function paymentRows(row,w,subject){
  const rows=[];
  for(const [key,label,totalKey] of [["collectionsByMethod",w.collections,"collectedMinor"],["refundsByMethod",w.refunds,"refundedMinor"]]){
    const entries=row[key]??[{method:"unclassified",amountMinor:row[totalKey]}];
    for(const entry of entries){
      if(BigInt(entry.amountMinor)!==0n) rows.push([subject,row.currency,label,w.methodNames[entry.method]??entry.method,
        {decimal:decimalAmount(entry.amountMinor,row.currency)}]);
    }
  }
  return rows;
}

function rows(data,w,documents){
  const start=documents?3:0,end=documents?fields.length:3;
  const prefix=[w.project,w.status,w.currency];
  if(documents) prefix.push(w.count);
  return [[...prefix,...w.labels.slice(start,end)],...data.projects.map(row=>[
    row.bookName,row.archived?w.archived:w.active,row.currency,...(documents?[{decimal:String(row.invoiceCount)}]:[]),
    ...fields.slice(start,end).map(key=>({decimal:decimalAmount(row[key],row.currency)}))
  ])];
}

export function fiscalFile(data,entity,month,locale,includeSettlement=false){
  checkFiscal(data,entity,month);
  const w=text[locale];
  const notes=[[w.entity,data.holder.name],["RUC",data.holder.taxIdentifier],[w.period,month],
    [w.status,data.holder.archived?w.archived:w.active],[w.notice],[w.guide]];
  if(data.totals.some(row=>row.currency!=="USD")) notes.push([w.foreign]);
  for(const row of data.totals){
    notes.push([w.total,row.currency],[w.books,String(row.bookCount)],[w.count,String(row.invoiceCount)]);
    fields.forEach((key,i)=>notes.push([w.labels[i],{decimal:decimalAmount(row[key],row.currency)}]));
  }
  if(includeSettlement){
    notes.push([w.settlementTitle],[w.settlementCaution],[w.project,w.currency,w.settlementType,w.method,w.amount]);
    for(const row of data.totals) notes.push(...paymentRows(row,w,w.total));
    for(const row of data.projects) notes.push(...paymentRows(row,w,row.bookName));
  }
  return buildTableXlsx(rows(data,w,false),{name:w.source,columns:6,widths:[38,18,15,22,22,22],freeze:true,
    summary:{name:w.summary,rows:notes},details:{name:w.docs,rows:rows(data,w,true),widths:[38,18,15,18,22,22,22,22,22,22]}});
}

export function fiscalPdf(data,entity,month,locale,includeSettlement=false){
  checkFiscal(data,entity,month);
  const w=text[locale];
  if(!w) throw Error("INVALID_WORKPAPER");
  const header=[[w.entity,data.holder.name],["RUC",data.holder.taxIdentifier],[w.period,month],
    [w.status,data.holder.archived?w.archived:w.active],[w.notice],[w.guide]];
  if(data.totals.some(row=>row.currency!=="USD")) header.push([w.foreign]);
  const groups=[];
  for(const row of data.totals){
    groups.push([[w.total,row.currency],[w.books,String(row.bookCount)],[w.count,String(row.invoiceCount)],
      ...fields.map((key,index)=>[w.labels[index],decimalAmount(row[key],row.currency)])]);
  }
  groups.push([[w.source,String(data.projects.length)],[w.project,w.status,w.currency,...w.labels.slice(0,3)],
    ...data.projects.map(row=>[row.bookName,row.archived?w.archived:w.active,row.currency,
      ...fields.slice(0,3).map(key=>decimalAmount(row[key],row.currency))])]);
  groups.push([[w.docs,String(data.projects.length)],[w.project,w.status,w.currency,w.count,...w.labels.slice(3)],
    ...data.projects.map(row=>[row.bookName,row.archived?w.archived:w.active,row.currency,String(row.invoiceCount),
      ...fields.slice(3).map(key=>decimalAmount(row[key],row.currency))])]);
  if(includeSettlement){
    groups.push([[w.settlementTitle],[w.settlementCaution],[w.total,w.currency,w.settlementType,w.method,w.amount],
      ...data.totals.flatMap(row=>paymentRows(row,w,w.total)),
      ...data.projects.flatMap(row=>paymentRows(row,w,row.bookName))]);
  }
  const repeated=header.slice(0,5);
  return buildTablePdf(w.title,header,{repeat:repeated,groups,lineWidth:78});
}

const node=(tag,value="")=>Object.assign(document.createElement(tag),{textContent:value});
export function createFiscalPanel(api){
  const panel=node("details");
  panel.id="fiscal-workpaper";
  document.querySelector("#legal-entity-panel").after(panel);
  const profile=createFiscalProfile(panel);
  const heading=node("summary"),guide=node("p"),notice=node("p"),form=node("form");
  const choose=node("select"),month=node("input"),settlement=node("input"),run=node("button"),download=node("button"),pdf=node("button");
  const status=node("p"),body=node("div");
  const label=control=>{
    const wrapper=node("label"),caption=node("span");
    wrapper.append(caption,control);
    form.append(wrapper);
    return caption;
  };
  const entityLabel=label(choose),monthLabel=label(month),settlementLabel=label(settlement);
  settlement.type="checkbox";
  month.type="month";
  month.required=true;
  choose.required=true;
  choose.name="holder";
  month.name="month";
  run.type="submit";
  download.type=pdf.type="button";
  status.setAttribute("role","status");
  form.append(run);
  panel.append(heading,guide,notice,form,status,body,download,pdf);
  const periodView=createFiscalPeriod(panel,api,checkFiscal);
  let scope,source,entities=[],language,w,version=0,report;
  function clear(){
    version++;
    report=undefined;
    body.replaceChildren();
    status.textContent="";
    download.hidden=pdf.hidden=true;
    download.disabled=pdf.disabled=false;
    run.disabled=false;
  }
  function table(title,values){
    const wrapper=node("div"),grid=node("table");
    wrapper.className="table-scroll";
    wrapper.tabIndex=0;
    wrapper.setAttribute("role","region");
    wrapper.setAttribute("aria-label",title);
    grid.append(node("caption",title));
    const header=grid.createTHead().insertRow(),data=grid.createTBody();
    for(const title of values[0]) header.append(Object.assign(node("th",title),{scope:"col"}));
    for(const row of values.slice(1)){
      const tr=data.insertRow();
      for(const item of row) tr.append(node("td",item?.decimal??item));
    }
    wrapper.append(grid);
    body.append(wrapper);
  }
  choose.addEventListener("change",clear);
  settlement.addEventListener("change",clear);
  const syncProfile=()=>{
    const entity=entities.find(entity=>entity.id===choose.value);
    profile(scope,entity,language);
    periodView(scope,entity,language);
  };
  choose.addEventListener("change",syncProfile);
  month.addEventListener("input",clear);
  panel.addEventListener("toggle",()=>{if(!panel.open) clear();});
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    clear();
    const holder=entities.find(item=>item.id===choose.value),period=month.value;
    if(!holder || !scope || panel.hidden) return;
    if(!/^\d{13}$/.test(holder.taxIdentifier??"")) {status.textContent=w.RUC_REQUIRED;return;}
    run.disabled=true;
    const turn=version;
    status.textContent=w.loading;
    try{
      const path="families/"+encodeURIComponent(scope.familyId)+"/legal-entities/"+encodeURIComponent(holder.id)+
        "/fiscal-workpaper?"+new URLSearchParams({month:period});
      const result=await api(path,"GET");
      if(turn!==version) return;
      checkFiscal(result,holder,period);
      if(!result.projects.length){status.textContent=w.empty;return;}
      body.append(node("h4",[result.holder.name,result.holder.taxIdentifier,period].join(" · ")));
      if(result.totals.some(row=>row.currency!=="USD")) body.append(node("p",w.foreign));
      for(const row of result.totals) {
        const line=node("p");
        line.textContent=[row.currency,w.labels[2]+" "+decimalAmount(row.netMinor,row.currency),
          w.labels[6]+" "+decimalAmount(row.documentNetMinor,row.currency)].join(" · ");
        body.append(line);
      }
      table(w.source,rows(result,w,false));
      table(w.docs,rows(result,w,true));
      report={result,holder,period};
      status.textContent=w.ready;
      download.hidden=pdf.hidden=false;
    }catch(error){
      if(turn===version){
        clear();
        status.textContent=["RUC_REQUIRED","FISCAL_CAPACITY","FISCAL_SCOPE_CHANGED","FISCAL_SETTLEMENT_CHANGED"].includes(error.message)?w[error.message]:w.error;
      }
    }finally{if(turn===version) run.disabled=false;}
  });
  const signature=data=>JSON.stringify({month:data.month,reviewRequired:data.reviewRequired,
    holder:[data.holder.id,data.holder.name,data.holder.country,data.holder.taxIdentifier,data.holder.archived],
    projects:data.projects.map(row=>[row.bookId,row.bookName,row.archived,row.currency,row.invoiceCount,...fields.map(key=>row[key]),
      JSON.stringify(row.collectionsByMethod??null),JSON.stringify(row.refundsByMethod??null)])
      .sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),
    totals:data.totals.map(row=>[row.currency,row.bookCount,row.invoiceCount,...fields.map(key=>row[key]),
      JSON.stringify(row.collectionsByMethod??null),JSON.stringify(row.refundsByMethod??null)])
      .sort((a,b)=>String(a[0]).localeCompare(String(b[0]))),warnings:[...(data.warnings??[])].sort()});
  async function exportCurrent(format){
    const current=report;
    if(!current || current.period!==month.value || current.holder.id!==choose.value || !scope || panel.hidden || !panel.open) return;
    if(!["owner","administrator"].includes(scope.role)){
      clear();
      status.textContent=w.exportRefresh;
      return;
    }
    const book=scope,holder=current.holder,period=current.period,turn=version;
    download.disabled=pdf.disabled=true;
    status.textContent=w.rechecking;
    try{
      const path="families/"+encodeURIComponent(book.familyId)+"/legal-entities/"+encodeURIComponent(holder.id)+
        "/fiscal-workpaper?"+new URLSearchParams({month:period});
      const fresh=await api(path,"GET");
      if(turn!==version || report!==current || scope!==book || !panel.open || panel.hidden ||
          choose.value!==holder.id || month.value!==period) return;
      checkFiscal(fresh,holder,period);
      if(signature(fresh)!==signature(current.result)){
        clear();
        status.textContent=w.exportRefresh;
        return;
      }
      const file=format==="pdf"?fiscalPdf(fresh,holder,period,language,settlement.checked):fiscalFile(fresh,holder,period,language,settlement.checked);
      save(file,"EC-"+period+"."+format);
      status.textContent=w.ready;
    }catch{
      if(turn===version && report===current){
        clear();
        status.textContent=w.exportRefresh;
      }
    }finally{
      if(turn===version && report===current) download.disabled=pdf.disabled=false;
    }
  }
  download.addEventListener("click",()=>exportCurrent("xlsx"));
  pdf.addEventListener("click",()=>exportCurrent("pdf"));
  return (book,all,locale)=>{
    if(scope===book && language===locale && source===all) return;
    clear();
    if(scope!==book) {
      panel.open=false;
      month.value=new Intl.DateTimeFormat("sv-SE",{year:"numeric",month:"2-digit",timeZone:"America/Guayaquil"}).format(new Date());
    }
    const previous=scope===book?choose.value:null;
    scope=book;
    language=locale;
    w=text[locale];
    entities=all.filter(item=>item.country==="EC");
    source=all;
    panel.hidden=!book || !["owner","administrator"].includes(book.role) || !entities.length;
    choose.replaceChildren(...entities.map(item=>new Option(
      [item.name,item.taxIdentifier,item.archivedAt?w.archived:null].filter(Boolean).join(" · "),item.id)));
    if(entities.some(item=>item.id===previous)) choose.value=previous;
    heading.textContent=w.title;
    guide.textContent=w.guide;
    notice.textContent=w.notice;
    entityLabel.textContent=w.entity;
    monthLabel.textContent=w.month;
    settlementLabel.textContent=w.includeSettlement;
    settlement.checked=false;
    run.textContent=w.run;
    download.textContent=w.download;
    pdf.textContent=w.pdfDownload;
    syncProfile();
  };
}
