import {apiFetch} from "./diagnostic-log.js";

const labels={
  es:{title:"Entregas del facturador",guide:"Cada lote pendiente requiere revisión. Recibirlo no registra movimientos ni confirma cobros.",
    help:"Cómo importar, conciliar o resolver un reintento",
    steps:["Elige Revisar lote. Comprueba el emisor, las fechas y los importes. Si todo coincide, marca la casilla y pulsa Guardar en bandeja.",
      "Vuelve a Entregas del facturador y elige Marcar como importado. Si ya estaban todos los eventos, basta con ese paso.",
      "En Conciliar cobros y devoluciones busca el día del pago. Comprueba el importe y los métodos antes de vincularlo con el diario."],
    retry:"Un reenvío idéntico no crea otro pendiente. Si falta una versión, importa primero los antecedentes y pide al proveedor que reenvíe el lote rechazado. Actualizar solo consulta los pendientes.",
    continuation:"Continúa una factura ya importada. Un reenvío puede omitir antecedentes idénticos. Revisa los eventos nuevos antes de guardar.",
    verified:"Este es el lote revisado en la bandeja.",version:"Versión",
    discardWarning:"Se retirará de pendientes. No borra documentos ni revierte pagos. Un reenvío idéntico no lo recuperará.",
    confirmWarning:"Se retirará solo si todos los eventos coinciden con la bandeja. No se concilian cobros aquí.",
    resolved:"Importación verificada. Lote retirado de pendientes.",removed:"Lote descartado. Los documentos y pagos no cambiaron.",
    access:"Comprueba tu sesión y los permisos de este proyecto antes de actualizar.",
    limited:"Demasiadas solicitudes. Espera antes de actualizar.",
    refreshError:"No se pudo actualizar la lista. Vuelve a consultarla.",
    batch:"Lote pendiente",received:"Recibido",details:"Ver fechas e importes",pageEmpty:"Esta página ya no tiene entregas. Vuelve a la anterior.",
    off:"Este proyecto no tiene un conector activo.",empty:"No hay entregas pendientes.",busy:"Consultando…",loading:"Preparando la vista previa…",
    review:"Revisar lote",confirmed:"Marcar como importado",discarded:"Descartar lote",confirm:"Confirmar",cancel:"Cancelar",previous:"Anterior",next:"Siguiente",refresh:"Actualizar",
    error:"No se pudo verificar el resultado. Actualiza la lista antes de continuar.",missing:"Faltan eventos idénticos en la bandeja. Revisa el lote y guarda la vista previa antes de marcarlo como importado.",
    conflict:"Esta entrega ya cambió. Actualiza la lista.",issued:"Emisión",paid:"Cobro",refunded:"Devolución",credit:"Nota de crédito",voided:"Anulación",replace:"Se reemplazará la selección de archivo actual."},
  en:{title:"Billing provider deliveries",guide:"Each pending batch needs review. Receipt does not post journal entries or confirm payments.",
    help:"How to import, match payments or handle a retry",
    steps:["Choose Review batch. Check the issuer, dates and amounts. If they match, check the box and select Save to inbox.",
      "Return to Billing provider deliveries and choose Mark imported. If all events are already in the inbox, this step is enough.",
      "In Match payments and refunds, find the payment date. Check the amount and methods before linking the payment to a journal entry."],
    retry:"An identical retry does not add another pending batch. If a version is missing, import earlier events first and ask the provider to resend the rejected batch. Refresh only checks pending deliveries.",
    continuation:"Continues a previously imported invoice. Identical earlier events may be omitted from a retry. Review new events before saving.",
    verified:"This is the batch reviewed in the inbox.",version:"Version",
    discardWarning:"Remove this batch from pending. This does not delete documents or reverse payments. An identical retry will not restore it.",
    confirmWarning:"The batch will be removed only if every event matches the inbox. Payments are not matched here.",
    resolved:"Import verified. Batch removed from pending.",removed:"Batch discarded. Documents and payments are unchanged.",
    access:"Check your session and project permissions before refreshing.",
    limited:"Too many requests. Wait before refreshing.",
    refreshError:"Could not refresh the list. Check it again.",
    batch:"Pending batch",received:"Received",details:"View dates and amounts",pageEmpty:"No deliveries left on this page. Go back to the previous page.",
    off:"There is no active connector for this project.",empty:"No pending deliveries.",busy:"Loading…",loading:"Preparing preview…",
    review:"Review batch",confirmed:"Mark imported",discarded:"Discard batch",confirm:"Confirm",cancel:"Cancel",previous:"Previous",next:"Next",refresh:"Refresh",
    error:"Could not verify the result. Refresh before continuing.",missing:"Matching events are missing. Review and save this batch before marking it imported.",
    conflict:"This delivery changed. Refresh the list.",issued:"Issue",paid:"Payment",refunded:"Refund",credit:"Credit note",voided:"Void",replace:"This replaces the current file selection."}
};
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
function button(key,w,onclick){
  const el=Object.assign(node("button",w[key]),{type:"button",onclick});
  el.dataset.delivery=key;
  return el;
}
// A sequence starting above 1 implies prior imported history, not necessarily a retransmission.
export function continuesInvoice(events){
  const starts=new Map();
  for(const event of events){
    if(event.invoiceId && Number.isSafeInteger(event.version))
      starts.set(event.invoiceId,Math.min(starts.get(event.invoiceId)??Infinity,event.version));
  }
  return [...starts.values()].some(version=>version>1);
}

export function createDeliveries(panel,locale,route,formatAmount,preview,resolved=()=>{}){
  const box=node("details"),heading=node("summary"),guide=node("p"),status=node("p"),body=node("div"),decision=node("div");
  box.id="invoice-deliveries";
  status.setAttribute("role","status");
  const help=node("details");
  box.append(heading,guide,help,status,decision,body);
  panel.querySelector("form").before(box);
  let task,source,scope,language,w,reviewedId;
  status.tabIndex=-1;
  function clear(){
    task?.abort();
    task=null;
    status.textContent="";
    guide.hidden=help.hidden=true;
    decision.replaceChildren();
    body.replaceChildren();
    body.hidden=false;
  }
  function failure(response){
    if([401,403,404].includes(response.status)) return "access";
    if(response.status===429) return "limited";
    return "error";
  }
  function summary(row,index){
    const received=new Intl.DateTimeFormat(language,{dateStyle:"medium",timeStyle:"medium",timeZone:scope.timeZone??"UTC"});
    const counts=new Map();
    for(const e of row.events)counts.set(e.kind,(counts.get(e.kind)??0)+1);
    const details=node("details");
    details.append(node("summary",w.details));
    const dates=new Intl.DateTimeFormat(language,{dateStyle:"medium",timeZone:"UTC"});
    for(const e of row.events) details.append(node("p",[dates.format(new Date(e.date)),w[e.kind],
      Number.isSafeInteger(e.version)?w.version+" "+e.version:"",
      e.amountMinor?formatAmount(e.amountMinor,language,scope.currency):""].filter(Boolean).join(" · ")));
    return [node("h4",w.batch+" "+index),
      ...(reviewedId && row.id===reviewedId?[node("strong",w.verified)]:[]),
      ...(continuesInvoice(row.events)?[node("p",w.continuation)]:[]),
      node("p",w.received+" · "+received.format(row.receivedAt)+" · "+received.resolvedOptions().timeZone),
      node("p",[...counts].map(([kind,count])=>w[kind]+" × "+count).join(" · ")),details];
  }
  function ask(row,action,offset,index,origin){
    status.textContent="";
    body.hidden=true;
    const key=crypto.randomUUID();
    const cancel=button("cancel",w,()=>{decision.replaceChildren();body.hidden=false;origin.focus();});
    const confirm=button("confirm",w,async()=>{
      if(task) return;
      if(action==="review"){
        box.open=false;
        await preview(row);
        return;
      }
      const request=task=new AbortController();
      status.textContent=w.busy;
      decision.replaceChildren();
      try{
        const response=await apiFetch(route("invoice-deliveries"),{method:"POST",signal:request.signal,redirect:"error",
          headers:{"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify({id:row.id,action})});
        if(!response.ok && response.status!==409)throw Error(failure(response));
        const result=await response.json();
        if(request!==task) return;
        if(!response.ok){
          if(result.code==="DELIVERY_NOT_IMPORTED") throw Error("missing");
          if(response.status===409) throw Error("conflict");
          throw Error();
        }
        if(result.id!==row.id || result.action!==action) throw Error();
        if(reviewedId===row.id){
          reviewedId=undefined;
          resolved(row.id);
        }
        await load(0,action==="confirmed"?w.resolved:w.removed);
      }catch(error){
        if(request!==task) return;
        clear();
        guide.hidden=help.hidden=false;
        status.textContent=["missing","conflict","access","limited"].includes(error.message)?w[error.message]:w.error;
        body.append(button("refresh",w,()=>load(offset)));
        if(box.open)status.focus();
      }
    });
    decision.replaceChildren(node("h4",w[action]),...summary(row,index),
      node("p",action==="review"?w.replace:action==="confirmed"?w.confirmWarning:w.discardWarning));
    decision.lastElementChild.id="delivery-consequence";
    for(const control of [confirm,cancel]){
      control.setAttribute("aria-label",control.textContent+" · "+w[action]+" · "+w.batch+" "+index);
      control.setAttribute("aria-describedby","delivery-consequence");
    }
    decision.append(confirm,cancel);
    cancel.focus();
  }
  async function load(offset,done=""){
    const navigating=body.contains(document.activeElement);
    clear();
    if(!box.open || box.hidden || !panel.open) return;
    const request=task=new AbortController();
    status.textContent=w.busy;
    try{
      const response=await apiFetch(route("invoice-deliveries",{offset}),{signal:request.signal,cache:"no-store",redirect:"error"});
      if(!response.ok) throw Error(failure(response));
      const result=await response.json();
      if(task!==request) return;
      if(typeof result.enabled!=="boolean" || !Array.isArray(result.pending) || result.pending.length>5) throw Error();
      status.textContent=[done,!result.enabled?w.off:!result.pending.length?(offset?w.pageEmpty:w.empty):""].filter(Boolean).join(" ");
      if(result.enabled){
        guide.hidden=help.hidden=false;
        for(const [position,row] of result.pending.entries()){
          if(!Number.isSafeInteger(row.receivedAt) || !Array.isArray(row.events) || !row.events.length || row.events.length>10 ||
            row.events.some(event=>!["issued","paid","credit","refunded","voided"].includes(event.kind) ||
            !/^\d{4}-\d{2}-\d{2}$/.test(event.date)||
            (event.kind==="voided"?event.amountMinor!==undefined:!/^\d{1,13}$/.test(event.amountMinor))||
            event.currency!==scope.currency || event.issuerTaxId!==source.issuerTaxId || event.establishment!==row.establishment || event.pointOfSale!==row.pointOfSale)) throw Error();
          const card=node("article"),index=offset+position+1;
          card.append(...summary(row,index));
          for(const key of ["review","confirmed","discarded"]) {
            const control=button(key,w,()=>ask(row,key,offset,index,control));
            control.setAttribute("aria-label",w[key]+" · "+w.batch+" "+index);
            card.append(control);
          }
          body.append(card);
        }
        if(offset) body.append(button("previous",w,()=>load(Math.max(0,offset-5))));
        if(result.nextOffset!=null) body.append(button("next",w,()=>load(result.nextOffset)));
      }
      task=null;
    }catch(error){
      if(request!==task) return;
      clear();
      const reason=["access","limited"].includes(error.message)?w[error.message]:w.refreshError;
      status.textContent=[done,reason].filter(Boolean).join(" ");
    }
    body.append(button("refresh",w,()=>load(offset)));
    if(box.open&&document.activeElement===document.body){
      if(done||status.textContent)status.focus();
      else if(navigating)body.querySelector("button")?.focus();
    }
  }
  box.ontoggle=()=>load(0);
  return (book,data,reviewed)=>{
    if(source===data && scope===book && language===locale() && reviewedId===reviewed) return;
    reviewedId=reviewed;
    clear();
    box.open=false;
    language=locale();
    w=labels[language];
    source=data;
    scope=book;
    box.hidden=!data?.ready;
    heading.textContent=w.title;
    guide.textContent=w.guide;
    help.open=false;
    const steps=node("ol");
    for(const text of w.steps)steps.append(node("li",text));
    help.replaceChildren(node("summary",w.help),steps,node("p",w.retry));
  };
}
