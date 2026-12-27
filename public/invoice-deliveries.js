import {apiFetch} from "./diagnostic-log.js";

const labels={
  es:{title:"Entregas del facturador",guide:"Revisa el lote antes de guardarlo en la bandeja. Después, márcalo como importado. Solo se retirará si todos los eventos coinciden. Descartar lo quita de la lista de pendientes.",
    off:"Este proyecto no tiene un conector activo.",empty:"No hay entregas pendientes.",busy:"Consultando…",loading:"Preparando la vista previa…",done:"Entrega retirada de pendientes.",
    review:"Revisar lote",confirmed:"Marcar como importado",discarded:"Descartar lote",confirm:"Confirmar",cancel:"Cancelar",previous:"Anterior",next:"Siguiente",refresh:"Actualizar",
    error:"No se pudo verificar el resultado. Actualiza la lista antes de continuar.",missing:"Faltan eventos idénticos en la bandeja. Revisa el lote y guarda la vista previa antes de marcarlo como importado.",
    conflict:"Esta entrega ya cambió. Actualiza la lista.",issued:"Emisión",paid:"Cobro",refunded:"Devolución",credit:"Nota de crédito",voided:"Anulación",replace:"Se reemplazará la selección de archivo actual."},
  en:{title:"Billing provider deliveries",guide:"Review each batch before saving to your inbox. Then mark it imported. All events must match. Discard removes a delivery from the pending list.",
    off:"There is no active connector for this project.",empty:"No pending deliveries.",busy:"Loading…",loading:"Preparing preview…",done:"Delivery removed from pending.",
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
export function createDeliveries(panel,locale,route,formatAmount,preview){
  const box=node("details"),heading=node("summary"),guide=node("p"),status=node("p"),body=node("div"),decision=node("div");
  box.id="invoice-deliveries";
  status.setAttribute("role","status");
  box.append(heading,guide,status,decision,body);
  panel.querySelector("form").before(box);
  let task,source,scope,language,w;
  function clear(){
    task?.abort();
    task=null;
    status.textContent="";
    decision.replaceChildren();
    body.replaceChildren();
    body.hidden=false;
  }
  function ask(row,action,offset){
    body.hidden=true;
    const key=crypto.randomUUID();
    const cancel=button("cancel",w,()=>{decision.replaceChildren();body.hidden=false;heading.focus();});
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
        const result=await response.json();
        if(request!==task) return;
        if(!response.ok){
          if(result.code==="DELIVERY_NOT_IMPORTED") throw Error("missing");
          if(response.status===409) throw Error("conflict");
          throw Error();
        }
        if(result.id!==row.id || result.action!==action) throw Error();
        await load(0,true);
      }catch(error){
        if(request!==task) return;
        clear();
        status.textContent=["missing","conflict"].includes(error.message)?w[error.message]:w.error;
        body.append(button("refresh",w,()=>load(offset)));
      }
    });
    decision.replaceChildren(node("h4",w[action]),node("p",row.events.map(e=>e.eventId).join(" · ")));
    if(action==="review") decision.append(node("p",w.replace));
    decision.append(confirm,cancel);
    cancel.focus();
  }
  async function load(offset,done=false){
    clear();
    if(!box.open || box.hidden || !panel.open) return;
    const request=task=new AbortController();
    status.textContent=w.busy;
    try{
      const response=await apiFetch(route("invoice-deliveries",{offset}),{signal:request.signal,cache:"no-store",redirect:"error"});
      if(!response.ok) throw Error();
      const result=await response.json();
      if(task!==request) return;
      if(typeof result.enabled!=="boolean" || !Array.isArray(result.pending) || result.pending.length>5) throw Error();
      status.textContent=[done?w.done:"",!result.enabled?w.off:!result.pending.length?w.empty:""].filter(Boolean).join(" ");
      if(result.enabled){
        for(const row of result.pending){
          if(!row.events.length || row.events.length>10 || row.events.some(event=>
            event.currency!==scope.currency || event.issuerTaxId!==source.issuerTaxId || event.establishment!==row.establishment || event.pointOfSale!==row.pointOfSale)) throw Error();
          const card=node("article");
          card.append(node("h4",[row.establishment,row.pointOfSale,new Date(row.receivedAt).toLocaleString(language)].join(" · ")));
          for(const e of row.events) card.append(node("p",[e.date,e.number??e.invoiceId,w[e.kind],e.amountMinor?formatAmount(e.amountMinor,language,scope.currency):""].filter(Boolean).join(" · ")));
          for(const key of ["review","confirmed","discarded"]) card.append(button(key,w,()=>ask(row,key,offset)));
          body.append(card);
        }
        if(offset) body.append(button("previous",w,()=>load(Math.max(0,offset-5))));
        if(result.nextOffset!=null) body.append(button("next",w,()=>load(result.nextOffset)));
      }
      task=null;
    }catch{
      if(request!==task) return;
      clear();
      status.textContent=w.error;
    }
    body.append(button("refresh",w,()=>load(offset)));
  }
  box.ontoggle=()=>load(0);
  return (book,data)=>{
    if(source===data && scope===book && language===locale()) return;
    clear();
    box.open=false;
    language=locale();
    w=labels[language];
    source=data;
    scope=book;
    box.hidden=!data?.ready;
    heading.textContent=w.title;
    guide.textContent=w.guide;
  };
}
