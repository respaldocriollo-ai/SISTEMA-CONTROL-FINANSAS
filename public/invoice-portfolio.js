import {apiFetch} from "./diagnostic-log.js";
import {buildTableXlsx,buildTablePdf,printablePdfText,decimalAmount,save} from "./report-export.js";

const labels={
  es:{title:"Cartera de comprobantes",guide:"Saldos de documentos importados a la fecha de corte. Se revisan por separado del diario y de las cuentas por cobrar. Un saldo cero no confirma la conciliación bancaria.",
    date:"Fecha de corte",state:"Estado",all:"Todos",pending:"Por vencer o para hoy",overdue:"Vencidos",settled:"Saldo cero",refund_due:"Por devolver",
    whole:"PDF y Excel incluyen todas las páginas del filtro.",of:"de",changed:"Cambió una página consultada. Vuelve a consultar la cartera antes de descargar.",
    run:"Consultar cartera",previous:"Anterior",next:"Siguiente",download:"Descargar Excel",pdf:"Descargar PDF",busy:"Consultando…",empty:"Sin documentos para este filtro.",
    error:"No se pudo comprobar la cartera. Actualiza la bandeja e inténtalo de nuevo.",capacity:"Hay demasiados documentos. Ajusta la fecha de corte o el estado.",
    invoiceCount:"Comprobantes",dueMinor:"Por cobrar",overdueMinor:"De los cuales vencidos",refundDueMinor:"Por devolver",
    netMinor:"Neto documental",netCollectedMinor:"Cobro neto",number:"Número",dueDate:"Vencimiento",issued:"Emisión",point:"Punto",site:"Establecimiento",
    summary:"Resumen",currency:"Moneda",issuer:"Emisor",page:"Página",project:"Proyecto",unknown:"Sin fecha"},
  en:{title:"Invoice balances",guide:"Imported document balances at the cutoff date. These are separate from the journal and receivables. A zero balance does not confirm bank reconciliation.",
    date:"As of",state:"Status",all:"All",pending:"Due today or later",overdue:"Overdue",settled:"Zero balance",refund_due:"Refund due",
    whole:"PDF and Excel include all pages of this filter.",of:"of",changed:"A page you viewed has changed. Review balances again before downloading.",
    run:"Review balances",previous:"Previous",next:"Next",download:"Download Excel",pdf:"Download PDF",busy:"Loading…",empty:"No documents for this filter.",
    error:"Could not verify balances. Refresh the inbox and retry.",capacity:"Too many documents. Change the cutoff date or status.",
    invoiceCount:"Documents",dueMinor:"Outstanding",overdueMinor:"Of which overdue",refundDueMinor:"Refund due",
    netMinor:"Net invoice",netCollectedMinor:"Net received",number:"Number",dueDate:"Due date",issued:"Issued",point:"Point",site:"Establishment",
    summary:"Summary",currency:"Currency",issuer:"Issuer",page:"Page",project:"Project",unknown:"Undated"}
};
const states=["all","pending","overdue","settled","refund_due"];
const amounts=["netMinor","netCollectedMinor","dueMinor","refundDueMinor"];
const totals=["dueMinor","overdueMinor","refundDueMinor"];
const node=(tag,value="")=>Object.assign(document.createElement(tag),{textContent:value});

export function verifyPortfolio(data,scope,complete=false){
  const check=ok=>{if(!ok) throw Error("INVALID_PORTFOLIO");};
  const amount=value=>{
    check(typeof value==="string" && /^\d+$/.test(value));
    return BigInt(value);
  };
  check(data?.reviewRequired===true && states.includes(data.state));
  for(const key of ["bookId","issuerTaxId","currency","asOf","state"]) check(data[key]===scope[key]);
  const count=data.totals.invoiceCount;
  check(Number.isSafeInteger(count) && count>=0 && Array.isArray(data.invoices));
  const limit=complete?500:25;
  const offset=complete?0:scope.offset;
  check(offset<=count && data.invoices.length===Math.min(limit,count-offset));
  check(data.nextOffset===(offset+limit<count?offset+limit:null));
  if(complete) check(count<=limit);
  const seen=new Set(),sums={dueMinor:0n,overdueMinor:0n,refundDueMinor:0n};
  for(const row of data.invoices){
    const key=row.invoiceId;
    check(row.invoiceId && !seen.has(key) && row.date<=data.asOf);
    seen.add(key);
    const [net,received,due,refund]=amounts.map(field=>amount(row[field]));
    check(net-received===due-refund && !(due && refund));
    const overdue=due>0n && row.dueDate && row.dueDate<data.asOf;
    check(row.state===(refund?"refund_due":overdue?"overdue":due?"pending":"settled"));
    check(data.state==="all" || row.state===data.state);
    sums.dueMinor+=due;
    sums.refundDueMinor+=refund;
    if(overdue) sums.overdueMinor+=due;
  }
  for(const field of totals){
    const expected=amount(data.totals[field]);
    check(count===data.invoices.length ? expected===sums[field] : expected>=sums[field]);
  }
  check(amount(data.totals.overdueMinor)<=amount(data.totals.dueMinor));
  return data;
}

export function portfolioFile(data,scope,locale){
  verifyPortfolio(data,scope,true);
  const w=labels[locale];
  const money=value=>({decimal:decimalAmount(value,scope.currency)});
  const rows=[[w.site,w.point,w.number,w.issued,w.dueDate,w.state,...amounts.map(key=>w[key])],
    ...data.invoices.map(row=>[row.establishment,row.pointOfSale,row.number,row.date,row.dueDate??w.unknown,
      w[row.state],...amounts.map(key=>money(row[key]))])];
  return buildTableXlsx(rows,{name:w.title,columns:10,freeze:true,widths:[20,16,30,16,16,26,22,22,22,22],
    summary:{name:w.summary,rows:[[w.project,scope.bookName],[w.issuer,data.holderName,data.issuerTaxId],
      [w.date,data.asOf],[w.currency,data.currency],[w.state,w[data.state]],[w.invoiceCount,String(data.totals.invoiceCount)],
      ...totals.map(key=>[w[key],money(data.totals[key])]),[w.guide]]}});
}

export function portfolioPdf(data,scope,locale){
  verifyPortfolio(data,scope,true);
  const w=labels[locale];
  const money=value=>{
    const amount=decimalAmount(value,data.currency);
    return locale==="es"?amount.replace(".",","):amount;
  };
  // Only the same fields as the spreadsheet. Each document stays together across page breaks.
  const repeat=[[w.date,data.asOf,w.currency,data.currency],[w.state,w[data.state],w.issuer,printablePdfText(data.issuerTaxId)]];
  const summary=[[w.project,printablePdfText(scope.bookName)],[w.issuer,printablePdfText(data.holderName)],
    ...repeat,[w.invoiceCount,String(data.totals.invoiceCount)],...totals.map(key=>[w[key],money(data.totals[key])]),[w.guide]];
  const groups=data.invoices.map((row,index)=>[
    [String(index+1)+". "+w.number,printablePdfText(row.number),w[row.state]],
    [w.site,printablePdfText(row.establishment),w.point,printablePdfText(row.pointOfSale)],
    [w.issued,row.date,w.dueDate,row.dueDate??w.unknown],
    [w.netMinor,money(row.netMinor),w.netCollectedMinor,money(row.netCollectedMinor)],
    [w.dueMinor,money(row.dueMinor),w.refundDueMinor,money(row.refundDueMinor)],[""]
  ]);
  return buildTablePdf(w.title,summary,{repeat,groups,lineWidth:52});
}

export function createPortfolio(parent,locale,route,formatAmount){
  const panel=node("details"),heading=node("summary"),hint=node("p"),form=node("form");
  panel.id="invoice-portfolio";
  const date=node("input"),state=node("select"),run=node("button");
  const status=node("output"),body=node("div");
  const previous=node("button"),next=node("button"),excel=node("button"),pdf=node("button");
  const dateText=node("span"),stateText=node("span");
  const dateLabel=node("label"),stateLabel=node("label");
  date.type="date";
  date.required=true;
  run.type="submit";
  dateLabel.append(dateText,date);
  stateLabel.append(stateText,state);
  form.append(dateLabel,stateLabel,run);
  const actions=node("div");
  actions.className="invoice-actions";
  actions.append(previous,next,excel,pdf);
  const coverage=node("p");
  coverage.id="invoice-export-coverage";
  status.tabIndex=-1;
  for(const button of [excel,pdf])button.setAttribute("aria-describedby",coverage.id);
  panel.append(heading,hint,form,status,coverage,body,actions);
  parent.append(panel);
  let book,source,w,language,controller,page,offset=0;
  // At most 20 reviewed pages per active filter. Never retain these across scopes.
  const viewed=new Map();
  function clear(preserve=false){
    if(preserve!==true)viewed.clear();
    coverage.hidden=true;
    coverage.textContent="";
    controller?.abort();
    controller=undefined;
    page=undefined;
    body.replaceChildren();
    status.textContent="";
    previous.hidden=next.hidden=excel.hidden=pdf.hidden=true;
    run.disabled=false;
  }
  function show(data){
    const money=value=>formatAmount(value,language,book.currency);
    const count=data.totals.invoiceCount;
    status.textContent=count?
      [w.invoiceCount+" "+count,w.page+" "+(1+offset/25)+" "+w.of+" "+Math.ceil(count/25)].join(" · "):w.empty;
    coverage.hidden=!count;
    coverage.textContent=count>500?w.capacity:count?w.whole:"";
    const summary=node("div");
    summary.className="totals";
    for(const key of totals){
      const block=node("p",w[key]);
      block.append(node("strong",money(data.totals[key])));
      summary.append(block);
    }
    const cards=node("div");
    cards.className="invoice-documents";
    for(const item of data.invoices){
      const card=node("article");
      card.append(node("h4",[item.number,w[item.state]].join(" · ")),
        node("p",[item.establishment,item.pointOfSale,item.date].join(" · ")),node("p",w.dueDate+" "+(item.dueDate??w.unknown)));
      for(const key of amounts){
        if(item[key]==="0" && key==="refundDueMinor") continue;
        card.append(node("p",w[key]+" "+money(item[key])));
      }
      cards.append(card);
    }
    body.replaceChildren(summary,cards);
    previous.hidden=offset===0;
    next.hidden=data.nextOffset===null;
    excel.hidden=pdf.hidden=!data.invoices.length||count>500;
    page=data;
  }
  async function request(start,format){
    const download=Boolean(format);
    if(!book || !source?.ready || !panel.open || !form.reportValidity()) return;
    const scope={bookId:book.id,bookName:book.name,currency:book.currency,issuerTaxId:source.issuerTaxId,
      asOf:date.value,state:state.value,offset:start};
    const snapshot=page;
    const origin=document.activeElement;
    clear(true);
    const task=controller=new AbortController();
    run.disabled=true;
    status.textContent=w.busy;
    try{
      const response=await apiFetch(route("invoice-portfolio",{asOf:scope.asOf,state:scope.state,offset:start,
        ...(download?{export:1}:{})}),{signal:task.signal,cache:"no-store"});
      const data=await response.json();
      if(controller!==task) return;
      if(!response.ok) throw Error(data.code);
      verifyPortfolio(data,scope,download);
      if(download){
        if(!snapshot || snapshot.holderId!==data.holderId || snapshot.holderName!==data.holderName ||
            !panel.open || date.value!==scope.asOf || state.value!==scope.state || locale()!==language ||
            [...totals,"invoiceCount"].some(field=>snapshot.totals[field]!==data.totals[field]) ||
            JSON.stringify(snapshot.invoices)!==JSON.stringify(data.invoices.slice(offset,offset+25))) throw Error();
        for(const [start,seen] of viewed){
          if(seen!==JSON.stringify(data.invoices.slice(start,start+25)))throw Error("PAGE_CHANGED");
        }
        const make=format==="pdf"?portfolioPdf:portfolioFile;
        save(make(data,scope,language),"cartera-"+scope.asOf+"."+format);
        show(snapshot);
      }else{
        if(snapshot&&(snapshot.holderId!==data.holderId||snapshot.holderName!==data.holderName||
            [...totals,"invoiceCount"].some(key=>snapshot.totals[key]!==data.totals[key])))throw Error("PAGE_CHANGED");
        if(data.totals.invoiceCount<=500){
          const rows=JSON.stringify(data.invoices);
          if(viewed.has(start)&&viewed.get(start)!==rows)throw Error("PAGE_CHANGED");
          viewed.set(start,rows);
        }
        offset=start;
        show(data);
      }
    }catch(error){
      if(controller===task) {
        if(download && snapshot && error.message==="PORTFOLIO_EXPORT_CAPACITY") show(snapshot);
        else viewed.clear();
        status.textContent=["PORTFOLIO_CAPACITY","PORTFOLIO_EXPORT_CAPACITY"].includes(error.message)?w.capacity:
          error.message==="PAGE_CHANGED"?w.changed:w.error;
      }
    }finally{
      if(controller===task){
        run.disabled=false;
        controller=undefined;
        if(panel.open&&document.activeElement===document.body){
          if(download&&page&&(origin===excel||origin===pdf)&&!origin.hidden)origin.focus();
          else status.focus();
        }
      }
    }
  }
  form.addEventListener("submit",event=>{
    event.preventDefault();
    clear();
    void request(0);
  });
  form.addEventListener("input",clear);
  state.addEventListener("change",clear);
  previous.onclick=()=>request(Math.max(0,offset-25));
  next.onclick=()=>request(page.nextOffset);
  excel.onclick=()=>request(0,"xlsx");
  pdf.onclick=()=>request(0,"pdf");
  panel.addEventListener("toggle",()=>{if(!panel.open) clear();});
  return (active,inbox,today)=>{
    if(active===book && inbox===source && language===locale()) return;
    clear();
    if(book!==active || !inbox?.ready) panel.open=false;
    book=active;
    source=inbox;
    language=locale();
    w=labels[language];
    panel.hidden=!book || !source?.ready;
    if(panel.hidden) return;
    date.value=date.max=today;
    state.replaceChildren(...states.map(key=>new Option(w[key],key)));
    heading.textContent=w.title;
    hint.textContent=w.guide;
    dateText.textContent=w.date;
    stateText.textContent=w.state;
    run.textContent=w.run;
    previous.textContent=w.previous;
    next.textContent=w.next;
    excel.textContent=w.download;
    pdf.textContent=w.pdf;
  };
}
