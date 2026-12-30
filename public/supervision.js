import {apiFetch} from "./diagnostic-log.js";
import {buildCashCutFile,validateCashCutPart,cashCutVisitTotals} from "./cash-cut.js";
import {decimalAmount,save} from "./report-export.js";

const labels={
  es:{discarded:"Descartada",deferred:"Reprogramada",title:"Supervisión de cajas",scope:"Solo lectura · Una caja y un día por consulta",desk:"Caja o profesional",date:"Fecha",read:"Consultar corte",
    loading:"Verificando el acceso y el corte…",error:"No se pudo validar el corte. Comprueba la conexión y vuelve a consultar.",
    total:"Cobros",notes:"Cobros y egresos del diario, sin financiación ni traslados. El efectivo esperado procede del cierre guardado.",
    cashIn:"Cobrado en efectivo",otherIn:"Otros medios",out:"Egresos",expected:"Efectivo esperado al cierre",opening:"Apertura",
    counted:"Efectivo contado",difference:"Diferencia",daily:"Cierre de caja",shift:"Cierre de turno",none:"Sin cierre de caja guardado para esta fecha.",
    partial:"Hay pagos sin clasificar o cambios posteriores. Comprueba las diferencias con el titular antes de usar este cálculo.",
    visits:"Atenciones",reversed:"Anulada",share:"Descargar",net:"Efectivo neto",internal:"Traslados netos",unknown:"Sin clasificar",methods:"Por medio de pago",
    change:"Cambio neto incluido en efectivo",credit_applied:"Saldo aplicado",cash:"Efectivo",transfer:"Transferencia",deposit:"Depósito",credit_card:"Tarjeta de crédito",debit_card:"Tarjeta de débito",card:"Tarjeta",other:"Otro",
    warning:"No sumes los cierres de turno al cierre diario. Solo se muestran turnos atribuibles a esta caja.", time:"Registrado",guide:"Guía de supervisión"},
  en:{discarded:"Dismissed",deferred:"Rescheduled",title:"Cash supervision",scope:"Read only · One account and one day at a time",desk:"Account or professional",date:"Date",read:"View report",
    loading:"Checking access and loading report…",error:"Unable to verify this report. Check your connection and try again.",
    total:"Collections",notes:"Journal collections and expenses exclude financing and transfers. Expected cash comes from the saved close.",
    cashIn:"Cash received",otherIn:"Other methods",out:"Expenses",expected:"Expected cash at close",opening:"Opening",
    counted:"Cash counted",difference:"Difference",daily:"Daily close",shift:"Shift close",none:"No daily close saved for this date.",
    partial:"Unclassified payments or later changes. Review discrepancies with the owner before using this calculation.",
    visits:"Visits",reversed:"Reversed",share:"Download",net:"Net cash",internal:"Net transfers",unknown:"Unclassified",methods:"By payment method",
    change:"Net change included in cash",credit_applied:"Applied credit",cash:"Cash",transfer:"Transfer",deposit:"Deposit",credit_card:"Credit card",debit_card:"Debit card",card:"Card",other:"Other",
    warning:"Do not add shift closes to the daily close. Only shifts attributable to this account are shown.",time:"Recorded",guide:"Supervision guide"}
};
const el=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text??""});
export function createSupervision(locale,changed){
  const panel=document.getElementById("supervision");
  const title=el("h2"),scope=el("p"),form=el("form"),desk=el("select"),date=el("input"),read=el("button"),guide=el("button");
  const result=el("div"),status=el("p"),exports=el("div");
  title.id="supervision-title";
  status.setAttribute("role","status");
  result.id="supervision-result";
  exports.className="supervision-downloads";
  guide.type="button";
  guide.className="secondary";
  guide.onclick=()=>{
    if(document.body.dataset.screen){
      document.dispatchEvent(new CustomEvent("open-help-topic",{detail:{key:"supervision"}}));
      return;
    }
    const help=document.querySelector("#workspace-help");
    const topic=help.querySelector('[data-help-topic="supervision"]');
    if(!topic)return;
    help.open=topic.open=true;
    topic.querySelector("summary").focus();
  };
  desk.required=date.required=true;
  date.type="date"; date.name="date"; desk.name="accountId";
  function field(control){
    const wrap=el("label"),caption=el("span");
    wrap.append(caption,control);form.append(wrap);return caption;
  }
  const deskLabel=field(desk),dateLabel=field(date);
  form.append(read);
  panel.append(title,scope,guide,form,status,result,exports);
  let book,task,report,message;
  const buttons=["pdf","xlsx"].map(format=>{
    const button=el("button");
    button.type="button"; button.dataset.supervisorFormat=format;
    button.onclick=()=>{if(report)void load(format);};
    exports.append(button);
    return button;
  });
  function clear(){
    task?.abort();
    task=report=message=undefined;
    result.replaceChildren(); status.textContent="";
    exports.hidden=true; read.disabled=false;
  }
  function render(){
    if(!book)return;
    const w=labels[locale()];
    title.textContent=w.title; scope.textContent=w.scope; guide.textContent=w.guide;
    deskLabel.textContent=w.desk; dateLabel.textContent=w.date; read.textContent=w.read;
    status.textContent=w[message]??"";
    read.disabled=!!task;
    exports.hidden=!report;
    buttons.forEach((b,i)=>{b.textContent=w.share+(i?" Excel":" PDF");});
    if(!report)return;
    const currency=book.currency;
    const amount=v=>v==null?"—":decimalAmount(v,currency).replace(".",locale()==="es"?",":".")+" "+currency;
    const details=report.supervision;
    const day=details.days.find(d=>d.date===report.from);
    const closing=report.days.find(d=>d.closureId);
    function list(rows){
      const dl=el("dl");
      for(const [key,value] of rows){
        const pair=el("div");
        pair.append(el("dt",key),el("dd",value));dl.append(pair);
      }
      result.append(dl);
    }
    result.replaceChildren(el("h3",report.account+" · "+report.from));
    const total=day?.incomeMinor??"0",cash=day?.cashIncomeMinor??"0";
    list([[w.total,amount(total)],[w.cashIn,amount(cash)],[w.otherIn,amount(BigInt(total)-BigInt(cash))],[w.out,amount(day?.expenseMinor??"0")]]);
    result.append(el("p",w.notes));
    const visitSummary=cashCutVisitTotals(report,locale());
    if(visitSummary.length)list(visitSummary);
    function close(row,label){
      result.append(el("h3",label));
      if(!row){result.append(el("p",w.none));return;}
      if(row.incomplete || row.changed || row.attentionAfterClose)result.append(Object.assign(el("p",w.partial),{className:"supervision-alert"}));
      const stamp=new Intl.DateTimeFormat(locale(),{timeZone:book.timeZone,dateStyle:"short",timeStyle:"short"}).format(new Date(row.closedAt));
      list([[w.expected,amount(row.expected)],[w.counted,amount(row.counted)],[w.difference,amount(row.difference)],
        [w.opening,amount(row.opening)],[w.net,amount(row.cash)],...(row.changeNet!=null?[[w.change,amount(row.changeNet)]]:[]),
        ...(row.internal!=null?[[w.internal,amount(row.internal)]]:[]),[w.time,stamp]]);
    }
    close(closing,w.daily);
    if(details.shifts.length)result.append(el("p",w.warning));
    for(const row of details.shifts)close(row,w.shift);
    if(day?.methods.length){
      result.append(el("h3",w.methods));
      for(const item of day.methods){
        result.append(el("strong",w[item.method]??w.unknown));
        list([[w.total,amount(item.incomeMinor)],[w.out,amount(item.expenseMinor)]]);
      }
    }
    if(report.attendances.length){
      const block=el("details"),items=el("ol");
      block.append(el("summary",w.visits),items);
      for(const visit of report.attendances){
        const line=el("li",amount(visit.signedMinor)+(visit.isReversal||visit.isReversed?" · "+w.reversed:visit.isDiscarded?" · "+w.discarded:visit.isDeferred?" · "+w.deferred:""));
        for(const payment of visit.payments)line.append(el("div",(w[payment.method]??w.unknown)+" · "+amount(payment.signedMinor)));
        items.append(line);
      }
      result.append(block);
    }
  }
  async function load(format){
    if(!book || !form.reportValidity())return;
    const {familyId,id,supervision}=book;
    const accountId=desk.value,from=date.value;
    clear();
    const controller=task=new AbortController();
    message="loading";render();
    try{
      const params=new URLSearchParams({familyId,accountId,from,to:from});
      const response=await apiFetch("/api/v1/books/"+encodeURIComponent(id)+"/cash-cut-report?"+params,
        {signal:controller.signal,cache:"no-store",redirect:"error"});
      if(controller!==task)return;
      if(response.status===401||response.status===403||response.status===404){changed();return;}
      if(!response.ok)throw Error();
      const data=validateCashCutPart(await response.json(),{from,to:from});
      if(controller!==task || desk.value!==accountId || date.value!==from)return;
      if(data.supervision?.grantId!==supervision.grantId || data.supervision.familyId!==familyId || data.supervision.bookId!==id || data.supervision.accountId!==accountId){changed();return;}
      if(data.supervision.currency!==book.currency || !data.supervision.days.every(d=>d.date===from) ||
         !data.supervision.shifts.every(d=>d.date===from))throw Error();
      report=data; message=undefined;render();
      if(format)save(buildCashCutFile(data,locale(),format),"corte-"+from+"."+format);
    }catch{
      if(controller!==task)return;
      clear();message="error";render();
    }finally{
      if(controller===task){task=undefined;read.disabled=false;}
    }
  }
  form.onsubmit=event=>{event.preventDefault();void load();};
  form.oninput=form.onchange=clear;
  window.addEventListener("offline",()=>{if(book)clear();});
  document.addEventListener("visibilitychange",()=>{if(book&&document.hidden)clear();});
  window.addEventListener("focus",()=>{if(book && report && !document.hidden)changed();});
  return {render,open(next){
    clear();book=next;panel.hidden=!book;
    desk.replaceChildren();
    if(!book)return;
    for(const a of book.supervision.accounts)desk.add(new Option(a.name,a.id));
    if(desk.length>1)desk.selectedIndex=-1;
    date.value=date.max=new Intl.DateTimeFormat("sv-SE",{timeZone:book.timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
    render();
  }};
}
