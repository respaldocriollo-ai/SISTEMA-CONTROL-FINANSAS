import {createFiscalPeriod} from "./fiscal-period.js";
import {createFiscalProfile} from "./fiscal-profile.js";
import {buildTableXlsx,decimalAmount,save} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";

const fields=["incomeMinor","expenseMinor","netMinor","issuedMinor","creditedMinor","voidedMinor","documentNetMinor","collectedMinor","refundedMinor"];
const text={
  es:{
    title:"Ecuador · Revisión mensual por RUC",entity:"Titular",month:"Mes",run:"Preparar revisión",download:"Descargar Excel",
    guide:"Compara el diario con los documentos importados de todos los proyectos del titular. Los documentos se muestran aparte para evitar contar una venta dos veces.",
    notice:"Uso interno. El RUC no se ha verificado con el SRI. Este archivo no calcula impuestos ni presenta una declaración.",
    source:"Diario",docs:"Documentos",summary:"Revisión",project:"Proyecto",currency:"Moneda",count:"Emisiones",
    labels:["Ingresos","Gastos","Resultado","Emitido","Notas de crédito","Anulado","Neto documental","Cobros","Reembolsos"],
    archived:"Archivado",foreign:"Revisa las monedas distintas de USD por separado. No se aplicaron conversiones.",
    empty:"Este titular no tiene proyectos.",loading:"Preparando revisión…",error:"No se pudo comprobar el informe. Revisa el titular y vuelve a consultar.",
    RUC_REQUIRED:"Registra un RUC de 13 dígitos en Titulares jurídicos.",FISCAL_CAPACITY:"El volumen supera el límite de revisión. No se generaron cifras parciales.",
    FISCAL_SCOPE_CHANGED:"Hay comprobantes cuya asignación cambió. Revisa el historial del titular antes de continuar.",
    total:"Total",ready:"Revisión lista",status:"Estado",active:"Activo",books:"Proyectos",period:"Período"
  },
  en:{
    title:"Ecuador · Monthly review by RUC",entity:"Legal entity",month:"Month",run:"Prepare review",download:"Download Excel",
    guide:"Compare the journal with imported documents from all projects for this entity. Documents are shown separately to avoid counting a sale twice.",
    notice:"For internal use. The RUC has not been verified with the SRI. This file does not calculate taxes or submit a tax return.",
    source:"Journal",docs:"Documents",summary:"Review",project:"Project",currency:"Currency",count:"Issued invoices",
    labels:["Income","Expenses","Result","Issued","Credit notes","Voided","Net documents","Collections","Refunds"],
    archived:"Archived",foreign:"Review currencies other than USD separately. No conversions were applied.",
    empty:"This entity has no projects.",loading:"Preparing review…",error:"Could not verify the report. Check the legal entity and try again.",
    RUC_REQUIRED:"Enter a 13-digit RUC under Legal entities.",FISCAL_CAPACITY:"The review limit was exceeded. No partial figures were generated.",
    FISCAL_SCOPE_CHANGED:"Some documents have changed assignments. Review the legal entity history before continuing.",
    total:"Total",ready:"Review ready",status:"Status",active:"Active",books:"Projects",period:"Period"
  }
};

export function checkFiscal(data,entity,month) {
  const ensure=ok=>{if(!ok) throw Error("INVALID_WORKPAPER");};
  ensure(data?.month===month && data.reviewRequired===true && data.holder?.id===entity.id &&
    data.holder.country==="EC" && data.holder.taxIdentifier===entity.taxIdentifier &&
    /^\d{13}$/.test(data.holder.taxIdentifier) && Array.isArray(data.projects) && Array.isArray(data.totals));
  const ids=new Set(), sums=new Map();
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
    const group=sums.get(row.currency)??{bookCount:0,invoiceCount:0};
    group.bookCount++;
    group.invoiceCount+=row.invoiceCount;
    for(const key of fields) group[key]=(group[key]??0n)+BigInt(row[key]);
    sums.set(row.currency,group);
  }
  for(const row of data.totals){
    verify(row);
    const group=sums.get(row.currency);
    ensure(group && group.bookCount===row.bookCount && group.invoiceCount===row.invoiceCount);
    for(const key of fields) ensure(group[key]===BigInt(row[key]));
    sums.delete(row.currency);
  }
  ensure(sums.size===0);
  return data;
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

export function fiscalFile(data,entity,month,locale){
  checkFiscal(data,entity,month);
  const w=text[locale];
  const notes=[[w.entity,data.holder.name],["RUC",data.holder.taxIdentifier],[w.period,month],
    [w.status,data.holder.archived?w.archived:w.active],[w.notice],[w.guide]];
  if(data.totals.some(row=>row.currency!=="USD")) notes.push([w.foreign]);
  for(const row of data.totals){
    notes.push([w.total,row.currency],[w.books,String(row.bookCount)],[w.count,String(row.invoiceCount)]);
    fields.forEach((key,i)=>notes.push([w.labels[i],{decimal:decimalAmount(row[key],row.currency)}]));
  }
  return buildTableXlsx(rows(data,w,false),{name:w.source,columns:6,widths:[38,18,15,22,22,22],freeze:true,
    summary:{name:w.summary,rows:notes},details:{name:w.docs,rows:rows(data,w,true),widths:[38,18,15,18,22,22,22,22,22,22]}});
}

const node=(tag,value="")=>Object.assign(document.createElement(tag),{textContent:value});
export function createFiscalPanel(api){
  const panel=node("details");
  panel.id="fiscal-workpaper";
  document.querySelector("#legal-entity-panel").after(panel);
  const profile=createFiscalProfile(panel);
  const heading=node("summary"),guide=node("p"),notice=node("p"),form=node("form");
  const choose=node("select"),month=node("input"),run=node("button"),download=node("button");
  const status=node("p"),body=node("div");
  const label=control=>{
    const wrapper=node("label"),caption=node("span");
    wrapper.append(caption,control);
    form.append(wrapper);
    return caption;
  };
  const entityLabel=label(choose),monthLabel=label(month);
  month.type="month";
  month.required=true;
  choose.required=true;
  choose.name="holder";
  month.name="month";
  run.type="submit";
  download.type="button";
  status.setAttribute("role","status");
  form.append(run);
  panel.append(heading,guide,notice,form,status,body,download);
  const periodView=createFiscalPeriod(panel,api,checkFiscal);
  let scope,source,entities=[],language,w,version=0,report;
  function clear(){
    version++;
    report=undefined;
    body.replaceChildren();
    status.textContent="";
    download.hidden=true;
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
      download.hidden=false;
    }catch(error){
      if(turn===version){
        clear();
        status.textContent=["RUC_REQUIRED","FISCAL_CAPACITY","FISCAL_SCOPE_CHANGED"].includes(error.message)?w[error.message]:w.error;
      }
    }finally{if(turn===version) run.disabled=false;}
  });
  download.addEventListener("click",()=>{
    if(!report || report.period!==month.value || report.holder.id!==choose.value) return;
    try{save(fiscalFile(report.result,report.holder,report.period,language),"EC-"+report.period+".xlsx");}
    catch{clear();status.textContent=w.error;}
  });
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
    run.textContent=w.run;
    download.textContent=w.download;
    syncProfile();
  };
}
