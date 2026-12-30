import {buildTablePdf,buildTableXlsx,decimalAmount,save} from "./report-export.js";

const fields=["incomeMinor","expenseMinor","netMinor","issuedMinor","creditedMinor","voidedMinor","documentNetMinor","collectedMinor","refundedMinor"];
const taxFields=["issuedBaseMinor","issuedTaxMinor","creditedBaseMinor","creditedTaxMinor","voidedBaseMinor","voidedTaxMinor",
  "documentBaseNetMinor","documentTaxNetMinor"];
const taxAmounts=taxFields.slice(0,6);
const settlementMethods=["cash","transfer","deposit","credit_card","debit_card","card","other","unclassified"];
const copy={
  es:{
    title:"Ecuador · Revisión por período",change:"Cambiar titular",type:"Período",reference:"Mes de referencia",
    month:"Mes",half:"Semestre",year:"Año",run:"Preparar período",download:"Descargar Excel del período",
    guide:"El semestre abarca enero a junio o julio a diciembre. El año incluye los doce meses. Cada moneda se revisa por separado.",
    notice:"Uso interno. El RUC no está verificado con el SRI. No se calculan impuestos ni se presentan declaraciones.",
    separation:"Los documentos y el diario se muestran por separado. No sumes sus resultados.",
    rechecking:"Verificando acceso y cifras de",loading:"Consultando",error:"No se pudo comprobar el período completo. Revisa el titular y vuelve a consultar.",
    invalid:"Se requiere un RUC de 13 dígitos.",empty:"Este titular no tiene proyectos.",ready:"Revisión del período lista",
    FISCAL_SETTLEMENT_CHANGED:"El desglose de cobros o devoluciones no coincide con sus importes; revisa los comprobantes.",
    FISCAL_DOCUMENT_CHANGED:"La base o el impuesto consignado no coincide con el comprobante; revisa los documentos antes de continuar.",
    summary:"Resumen",months:"Meses",projects:"Proyectos",currency:"Moneda",entity:"Titular",status:"Estado",
    project:"Proyecto",active:"Activo",archived:"Archivado",count:"Emisiones",
    labels:["Ingresos","Gastos","Resultado del diario","Emitido","Notas de crédito","Anulado","Neto documental","Cobros","Reembolsos"],
    includeSettlement:"Incluir desglose por método de cobros y devoluciones documentales",settlementTitle:"Cobros y devoluciones documentales por método",
    settlementType:"Movimiento",method:"Método",amount:"Importe",collections:"Cobro",refunds:"Devolución",total:"Total",
    settlementCaution:"El total por moneda ya incluye los proyectos; no sumes ambas filas de detalle.",
    taxTitle:"Bases e impuestos consignados en documentos",taxNote:"Importes copiados de comprobantes importados; no calcula impuestos ni determina tarifas u obligaciones del SRI. El total por moneda incluye los proyectos; no sumes ambas filas de detalle.",
    taxLabels:["Base emitida","Impuesto emitido","Base en créditos","Impuesto en créditos","Base anulada","Impuesto anulado","Base documental neta","Impuesto documental neto"],unavailable:"No disponible en documentos antiguos",
    methodNames:{cash:"Efectivo",transfer:"Transferencia",deposit:"Depósito",credit_card:"Tarjeta de crédito",
      debit_card:"Tarjeta de débito",card:"Tarjeta",other:"Otro",unclassified:"Sin desglose (registro antiguo)"}
  },
  en:{
    title:"Ecuador · Period review",change:"Change legal entity",type:"Period",reference:"Reference month",
    month:"Month",half:"Half year",year:"Year",run:"Prepare period",download:"Download period in Excel",
    guide:"Half years run from January through June or July through December. A year includes all twelve months. Each currency is reviewed separately.",
    notice:"For internal use. The RUC has not been verified with the SRI. This review does not calculate taxes or submit a return.",
    separation:"Documents and journal entries are shown separately. Do not add their results together.",
    rechecking:"Checking access and figures for",loading:"Loading",error:"Could not verify the entire period. Check the legal entity and try again.",
    invalid:"A 13-digit RUC is required.",empty:"This entity has no projects.",ready:"Period review ready",
    FISCAL_SETTLEMENT_CHANGED:"A collection or refund method split does not match its amount; review the documents.",
    FISCAL_DOCUMENT_CHANGED:"A stated base or tax amount does not match its document; review the documents before continuing.",
    summary:"Summary",months:"Months",projects:"Projects",currency:"Currency",entity:"Legal entity",status:"Status",
    project:"Project",active:"Active",archived:"Archived",count:"Issued invoices",
    labels:["Income","Expenses","Journal result","Issued","Credit notes","Voided","Net documents","Collections","Refunds"],
    includeSettlement:"Include document collections and refunds by payment method",settlementTitle:"Document collections and refunds by method",
    settlementType:"Movement",method:"Method",amount:"Amount",collections:"Collection",refunds:"Refund",total:"Total",
    settlementCaution:"The currency total already includes the project rows; do not add both levels together.",
    taxTitle:"Document stated bases and taxes",taxNote:"Values copied from imported documents; this does not calculate taxes or determine SRI rates or obligations. Currency totals include the projects; do not add both detail levels.",
    taxLabels:["Issued base","Issued tax","Credit base","Credit tax","Voided base","Voided tax","Net document base","Net document tax"],unavailable:"Unavailable in older documents",
    methodNames:{cash:"Cash",transfer:"Transfer",deposit:"Deposit",credit_card:"Credit card",debit_card:"Debit card",
      card:"Card",other:"Other",unclassified:"Unclassified (legacy record)"}
  }
};
function ensure(ok){
  if(!ok) throw Error("INVALID_FISCAL_PERIOD");
}

export function fiscalMonths(month,period){
  ensure(typeof month==="string" && /^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(month) && ["month","half","year"].includes(period));
  const size=period==="month"?1:period==="half"?6:12;
  const start=Math.floor((Number(month.slice(5))-1)/size)*size+1;
  return Array.from({length:size},(_,i)=>month.slice(0,5)+String(start+i).padStart(2,"0"));
}

function scopeKey(result){
  const {name,archived}=result.holder;
  ensure(typeof name==="string" && typeof archived==="boolean" && result.projects.length<=100);
  const roster=result.projects.map(({bookId,bookName,currency,archived})=>{
    ensure(typeof bookId==="string" && typeof archived==="boolean");
    return JSON.stringify([bookId,bookName,currency,archived]);
  });
  return JSON.stringify([name,archived,roster.sort()]);
}

function merge(groups,key,source,meta){
  const row=groups.get(key)??{...meta,invoiceCount:0};
  row.invoiceCount+=source.invoiceCount;
  ensure(Number.isSafeInteger(row.invoiceCount));
  for(const field of fields) row[field]=String(BigInt(row[field]??0)+BigInt(source[field]));
  for(const [key,totalKey] of [["collectionsByMethod","collectedMinor"],["refundsByMethod","refundedMinor"]]){
    const sourceValues=source[key]??[{method:"unclassified",amountMinor:source[totalKey]}];
    const previous=new Map((row[key]??[]).map(entry=>[entry.method,BigInt(entry.amountMinor)]));
    for(const entry of sourceValues) previous.set(entry.method,(previous.get(entry.method)??0n)+BigInt(entry.amountMinor));
    row[key]=settlementMethods.map(method=>({method,amountMinor:String(previous.get(method)??0n)}));
  }
  const tax=source.taxBreakdown??null;
  if(!Object.hasOwn(row,"taxBreakdown")) row.taxBreakdown=tax?{...tax}:null;
  else if(!tax || !row.taxBreakdown) row.taxBreakdown=null;
  else {
    for(const field of taxAmounts) row.taxBreakdown[field]=String(BigInt(row.taxBreakdown[field])+BigInt(tax[field]));
    row.taxBreakdown.documentBaseNetMinor=String(BigInt(row.taxBreakdown.issuedBaseMinor)-BigInt(row.taxBreakdown.creditedBaseMinor)-BigInt(row.taxBreakdown.voidedBaseMinor));
    row.taxBreakdown.documentTaxNetMinor=String(BigInt(row.taxBreakdown.issuedTaxMinor)-BigInt(row.taxBreakdown.creditedTaxMinor)-BigInt(row.taxBreakdown.voidedTaxMinor));
  }
  groups.set(key,row);
}

// Reuse the monthly validator and require the same project roster for the whole
// period. A book is counted once even when it appears in all twelve months.
export function groupFiscalPeriod(map,entity,month,period,checkFiscal){
  const months=fiscalMonths(month,period);
  ensure(map instanceof Map && map.size===months.length && entity?.country==="EC");
  const projects=new Map(),totals=new Map(),monthly=[];
  let holder,roster;
  for(const date of months){
    const current=checkFiscal(map.get(date),entity,date);
    holder??=current.holder;
    const key=scopeKey(current);
    roster??=key;
    ensure(roster===key);
    for(const row of current.projects){
      const {bookId,bookName,archived,currency}=row;
      merge(projects,bookId,row,{bookId,bookName,archived,currency});
    }
    for(const row of current.totals){
      const {currency,bookCount}=row;
      monthly.push({...row,month:date});
      merge(totals,currency,row,{currency,bookCount});
    }
  }
  const byCurrency=(a,b)=>a.currency.localeCompare(b.currency);
  return {holder,months,monthly:monthly.sort(byCurrency),totals:[...totals.values()].sort(byCurrency),
    projects:[...projects.values()].sort(byCurrency)};
}

function tables(data,w){
  const values=row=>[{decimal:String(row.invoiceCount)},...fields.map(key=>({decimal:decimalAmount(row[key],row.currency)}))];
  const tail=[w.count,...w.labels];
  return [
    [[w.currency,w.month,w.projects,...tail],...data.monthly.map(row=>[row.currency,row.month,String(row.bookCount),...values(row)])],
    [[w.currency,w.project,w.status,...tail],...data.projects.map(row=>[row.currency,row.bookName,row.archived?w.archived:w.active,...values(row)])]
  ];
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

function taxRows(rows,w,subject){
  if(!rows.some(row=>Object.hasOwn(row,"taxBreakdown"))) return null;
  return [[subject,w.currency,...w.taxLabels],...rows.map(row=>row.taxBreakdown
    ? [row.month??row.bookName??w.total,row.currency,...taxFields.map(key=>({decimal:decimalAmount(row.taxBreakdown[key],row.currency)}))]
    : [row.month??row.bookName??w.total,row.currency,w.unavailable,...taxFields.map(()=>"")])];
}

function taxPdfRows(rows,w){
  if(!rows.some(row=>Object.hasOwn(row,"taxBreakdown"))) return null;
  const out=[[w.project,w.currency,w.status,w.amount]];
  for(const row of rows){
    const name=row.month??row.bookName??w.total;
    if(!row.taxBreakdown){out.push([name,row.currency,w.unavailable]);continue;}
    for(const key of taxFields) out.push([name,row.currency,w.taxLabels[taxFields.indexOf(key)],
      decimalAmount(row.taxBreakdown[key],row.currency)]);
  }
  return out;
}

function taxPdfGroups(rows,w){
  const detail=taxPdfRows(rows,w);
  if(!detail) return null;
  return [[{kind:"section",cells:[w.taxTitle]},{kind:"note",cells:[w.taxNote]},
    ...detail.map((cells,i)=>({kind:i===0?"heading":i%2?"plain":"stripe",cells,
      weights:cells.length===3?[26,15,59]:[26,15,40,19]}))]];
}

const range=months=>months.length===1?months[0]:months[0]+" – "+months.at(-1);
export function fiscalPeriodFile(map,entity,month,period,locale,checkFiscal,format="xlsx",includeSettlement=false){
  const data=groupFiscalPeriod(map,entity,month,period,checkFiscal);
  ensure(data.projects.length);
  const w=copy[locale];
  const [monthly,projects]=tables(data,w);
  const summary=[[w.entity,data.holder.name],["RUC",data.holder.taxIdentifier],
    [w.status,data.holder.archived?w.archived:w.active],[w.type,range(data.months)],
    [w.notice],[w.separation]];
  for(const row of data.totals){
    summary.push([w.currency,row.currency],[w.projects,String(row.bookCount)],[w.count,String(row.invoiceCount)]);
    fields.forEach((key,i)=>summary.push([w.labels[i],{decimal:decimalAmount(row[key],row.currency)}]));
  }
  if(includeSettlement){
    summary.push([w.settlementTitle],[w.settlementCaution],[w.project,w.currency,w.settlementType,w.method,w.amount]);
    for(const row of data.totals) summary.push(...paymentRows(row,w,w.total));
    for(const row of data.projects) summary.push(...paymentRows(row,w,row.bookName));
  }
  const documentTaxes=taxRows([...data.totals,...data.monthly,...data.projects],w,w.project);
  if(documentTaxes) summary.push([],[w.taxTitle],[w.taxNote],...documentTaxes);
  if(format==="pdf"){
    const header=summary.slice(0,6);
    function section(title,row,details){
      const amounts=fields.map((key,i)=>[w.labels[i],decimalAmount(row[key],row.currency)]);
      return [[title,row.currency,...details],[w.count,String(row.invoiceCount)],...amounts,[" "]];
    }
    const groups=[
      ...data.totals.map(row=>section(w.summary,row,[w.projects,String(row.bookCount)])),
      ...data.monthly.map(row=>section(w.month,row,[row.month,w.projects,String(row.bookCount)])),
      ...data.projects.map(row=>section(w.project,row,[row.bookName,row.archived?w.archived:w.active]))
    ];
    if(includeSettlement) groups.push([{cells:[w.settlementTitle],kind:"section"},{cells:[w.settlementCaution],kind:"note"},
      ...[[w.total,w.currency,w.settlementType,w.method,w.amount],
      ...data.totals.flatMap(row=>paymentRows(row,w,w.total)),
      ...data.projects.flatMap(row=>paymentRows(row,w,row.bookName))].map((cells,i)=>({
        cells,kind:i===0?"heading":i%2?"plain":"stripe",weights:[18,13,17,36,16]}))]);
    const documentTaxes=taxPdfGroups([...data.totals,...data.monthly,...data.projects],w);
    if(documentTaxes) groups.push(...documentTaxes);
    return buildTablePdf(w.title,header,{repeat:header,groups,lineWidth:76});
  }
  ensure(format==="xlsx");
  const widths=[16,38,19,...Array(10).fill(24)];
  return buildTableXlsx(monthly,{name:w.months,columns:widths.length,widths,freeze:true,
    summary:{name:w.summary,rows:summary},details:{name:w.projects,rows:projects,widths}});
}

const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
function table(title,rows){
  const wrap=node("div"),grid=node("table");
  wrap.className="table-scroll";
  wrap.tabIndex=0;
  wrap.setAttribute("role","region");
  wrap.setAttribute("aria-label",title);
  grid.append(node("caption",title));
  const header=grid.createTHead().insertRow(),body=grid.createTBody();
  for(const label of rows[0]) header.append(Object.assign(node("th",label),{scope:"col"}));
  for(const row of rows.slice(1)){
    const tr=body.insertRow();
    for(const cell of row) tr.append(node("td",cell?.decimal??cell));
  }
  wrap.append(grid);
  return wrap;
}

export function createFiscalPeriod(anchor,api,checkFiscal){
  const panel=node("details"),heading=node("summary"),identity=node("p"),change=node("button");
  panel.id="fiscal-period";
  anchor.after(panel);
  const guide=node("p"),notice=node("p"),form=node("form"),period=node("select"),month=node("input");
  const settlement=node("input"),run=node("button"),download=node("button"),pdf=node("button"),status=node("p"),body=node("div");
  const field=control=>{
    const label=node("label"),caption=node("span");
    label.append(caption,control);
    form.append(label);
    return caption;
  };
  const typeLabel=field(period),monthLabel=field(month),settlementLabel=field(settlement);
  settlement.type="checkbox";
  period.name="period";
  month.type="month";
  month.required=true;
  month.name="month";
  run.type="submit";
  pdf.type=change.type=download.type="button";
  run.dataset.period="run";
  pdf.dataset.period="pdf";
  download.dataset.period="download";
  status.setAttribute("role","status");
  form.append(run);
  panel.append(heading,identity,change,guide,notice,form,status,body,download,pdf);
  panel.hidden=pdf.hidden=download.hidden=true;
  let version=0,scope,holder,language,w,report;
  function clear(){
    version++;
    report=null;
    pdf.disabled=download.disabled=false;
    status.textContent="";
    pdf.hidden=download.hidden=true;
    body.replaceChildren();
    run.disabled=!/^\d{13}$/.test(holder?.taxIdentifier??"");
    if(run.disabled && w && !panel.hidden) status.textContent=w.invalid;
  }
  function available(){
    return !panel.hidden && panel.open && holder?.country==="EC" && ["owner","administrator"].includes(scope?.role);
  }
  month.addEventListener("input",clear);
  settlement.addEventListener("change",clear);
  period.addEventListener("change",clear);
  panel.addEventListener("toggle",()=>{if(!panel.open) clear();});
  change.onclick=()=>{
    anchor.open=true;
    anchor.querySelector('select[name="holder"]')?.focus();
  };
  // Re-read every included month before creating a file. A permission,
  // assignment or amount may have changed since the preview.
  async function readPeriod(months,turn,preview){
    const map=new Map();
    const path="families/"+encodeURIComponent(scope.familyId)+"/legal-entities/"+encodeURIComponent(holder.id)+"/fiscal-workpaper?month=";
    let roster;
    for(const date of months){
      status.textContent=(preview?w.rechecking:w.loading)+" "+date;
      const result=await api(path+date,"GET");
      ensure(turn===version && available());
      const key=scopeKey(checkFiscal(result,holder,date));
      roster??=key;
      ensure(roster===key);
      if(preview) ensure(report===preview && preview.ref===month.value && preview.kind===period.value &&
        JSON.stringify(result)===JSON.stringify(preview.map.get(date)));
      map.set(date,result);
    }
    return map;
  }
  form.onsubmit=async event=>{
    event.preventDefault();
    clear();
    if(!available() || run.disabled) return;
    const turn=version,ref=month.value,kind=period.value;
    run.disabled=true;
    try{
      const months=fiscalMonths(ref,kind);
      const map=await readPeriod(months,turn);
      if(turn!==version || !available()) return;
      const data=groupFiscalPeriod(map,holder,ref,kind,checkFiscal);
      if(!data.projects.length){status.textContent=w.empty;return;}
      body.append(node("h4",range(months)),node("p",w.separation));
      for(const row of data.totals){
        body.append(node("p",[row.currency,...[2,6].map(i=>w.labels[i]+" "+decimalAmount(row[fields[i]],row.currency))].join(" · ")));
      }
      const [monthly,projects]=tables(data,w);
      body.append(table(w.months,monthly),table(w.projects,projects));
      const documentTaxes=taxRows([...data.totals,...data.monthly,...data.projects],w,w.project);
      if(documentTaxes) body.append(node("h4",w.taxTitle),node("p",w.taxNote),table(w.taxTitle,documentTaxes));
      report={map,ref,kind,months};
      status.textContent=w.ready;
      pdf.hidden=download.hidden=false;
    }catch(error){
      if(turn===version){clear();status.textContent=w[error?.message]??w.error;}
    }finally{if(turn===version) run.disabled=false;}
  };
  for(const [control,format] of [[download,"xlsx"],[pdf,"pdf"]]) control.onclick=async()=>{
    if(run.disabled || !available() || !report || report.ref!==month.value || report.kind!==period.value) return;
    const turn=version,preview=report;
    run.disabled=pdf.disabled=download.disabled=true;
    try{
      const {ref,kind,months}=preview;
      const map=await readPeriod(months,turn,preview);
      ensure(turn===version && report===preview && available() && ref===month.value && kind===period.value);
      const file=fiscalPeriodFile(map,holder,ref,kind,language,checkFiscal,format,settlement.checked);
      save(file,"EC-"+months[0]+(months.length>1?"_"+months.at(-1):"")+"."+format);
      status.textContent=w.ready;
    }catch(error){
      if(turn===version){clear();status.textContent=w[error?.message]??w.error;}
    }finally{
      if(turn===version) run.disabled=pdf.disabled=download.disabled=false;
    }
  };
  return (book,entity,locale)=>{
    const same=scope===book && holder?.id===entity?.id;
    scope=book;
    holder=entity;
    language=locale;
    w=copy[locale];
    panel.hidden=!book || entity?.country!=="EC" || !["owner","administrator"].includes(book.role);
    panel.open=false;
    clear();
    identity.textContent="";
    if(panel.hidden) return;
    heading.textContent=w.title;
    identity.textContent=[holder.name,holder.taxIdentifier,holder.archivedAt?w.archived:""].filter(Boolean).join(" · ");
    change.textContent=w.change;
    guide.textContent=w.guide;
    notice.textContent=w.notice;
    typeLabel.textContent=w.type;
    monthLabel.textContent=w.reference;
    settlementLabel.textContent=w.includeSettlement;
    settlement.checked=false;
    const prior=period.value;
    period.replaceChildren(...["month","half","year"].map(key=>new Option(w[key],key)));
    period.value=same && prior?prior:"half";
    if(!same) month.value=new Intl.DateTimeFormat("sv-SE",{year:"numeric",month:"2-digit",timeZone:"America/Guayaquil"}).format();
    run.textContent=w.run;
    pdf.textContent=language==="es"?"Descargar PDF del período":"Download period as PDF";
    download.textContent=w.download;
  };
}
