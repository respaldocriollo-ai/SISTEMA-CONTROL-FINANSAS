import {matchFile} from "./match-export.js";
import {save} from "./report-export.js";
import {apiFetch} from "./diagnostic-log.js";

const labels={
  es:{download:"Excel del día",limit:"Más de 500 pagos. No se generó un archivo parcial.",title:"Conciliar cobros y devoluciones",guide:"Elige el día del pago. Compara la factura con los movimientos del mismo valor y medios de pago. Vincular o quitar un vínculo conserva los saldos del diario.",
    date:"Fecha del pago",search:"Buscar pagos",paid:"Cobro",refunded:"Devolución",matched:"Vinculado",unmatched:"Sin vincular",unlinked:"Vínculo retirado",reversed:"Asiento revertido",
    empty:"No hay pagos importados para ese día.",none:"Sin movimientos compatibles disponibles.",entry:"Asiento",link:"Vincular",unlink:"Quitar vínculo",reason:"Motivo (3 a 180 caracteres)",
    cancel:"Cancelar",confirm:"Confirmar",previous:"Pagos anteriores",next:"Más pagos",back:"Movimientos anteriores",more:"Más movimientos",
    busy:"Consultando…",save:"Guardando…",fail:"No se pudo verificar el resultado. Consulta de nuevo antes de repetir la operación.",conflict:"Los datos cambiaron. Vuelve a buscar y revisa el asiento.",
    cash:"Efectivo",transfer:"Transferencia",deposit:"Depósito",credit_card:"Tarjeta de crédito",debit_card:"Tarjeta de débito",card:"Tarjeta",other:"Otro"},
  en:{download:"Daily Excel",limit:"More than 500 payments. No partial file generated.",title:"Match payments and refunds",guide:"Select the payment date. Compare each invoice with entries for the same amount and payment methods. Linking and unlinking preserve journal balances.",
    date:"Payment date",search:"Find payments",paid:"Payment",refunded:"Refund",matched:"Linked",unmatched:"Not linked",unlinked:"Unlinked",reversed:"Reversed entry",
    empty:"No imported payments on this date.",none:"No compatible entries available.",entry:"Entry",link:"Link",unlink:"Unlink",reason:"Reason (3 to 180 characters)",
    cancel:"Cancel",confirm:"Confirm",previous:"Previous payments",next:"More payments",back:"Previous entries",more:"More entries",
    busy:"Loading…",save:"Saving…",fail:"Could not verify the result. Search again before repeating the operation.",conflict:"Data changed. Search again and review the entry.",
    cash:"Cash",transfer:"Transfer",deposit:"Deposit",credit_card:"Credit card",debit_card:"Debit card",card:"Card",other:"Other"}
};

const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
function button(action,label,run){
  const el=node("button",label);
  el.type="button";
  el.dataset.match=action;
  el.onclick=run;
  return el;
}

export function createMatches(panel,locale,route,formatAmount){
  const box=node("details"),summary=node("summary"),guide=node("p"),label=node("label");
  const date=node("input"),status=node("p"),list=node("div"),review=node("div");
  const search=button("search","",()=>load(0));
  const download=button("download","",async()=>{
    if(request || !date.reportValidity()) return;
    const task=request=new AbortController();
    const day=date.value;
    status.textContent=w.busy;
    download.disabled=true;
    list.hidden=true;
    try{
      const blob=await matchFile({date:day,currency:book.currency,bookName:book.name,issuerTaxId:issuer},language,async ()=>{
        if(request!==task) throw Error();
        const response=await apiFetch(route("invoice-matches",{date:day,export:"daily"}),{signal:task.signal,cache:"no-store",redirect:"error"});
        if(response.status===422 && (await response.json()).code==="MATCH_LIMIT") throw Error("MATCH_LIMIT");
        if(!response.ok) throw Error();
        return response.json();
      });
      if(request!==task) return;
      save(blob,"conciliacion-"+day+".xlsx");
      status.textContent="";
    }catch(error){
      if(request===task) status.textContent=error.message==="MATCH_LIMIT"?w.limit:error.message==="MATCH_EMPTY"?w.empty:w.fail;
    }finally{
      if(request===task){request=null;download.disabled=false;list.hidden=false;}
    }
  });
  box.id="invoice-matches";
  date.type="date";
  date.required=true;
  status.setAttribute("role","status");
  box.append(summary,guide,label,search,download,status,review,list);
  panel.append(box);
  let request,book,issuer,w,page,events,next,language,source;
  const money=value=>formatAmount(value,language,book.currency);
  function reset(){
    request?.abort();
    request=null;
    events=[];
    download.hidden=true;
    download.disabled=false;
    review.replaceChildren();
    list.replaceChildren();
    list.hidden=false;
    status.textContent="";
    date.disabled=search.disabled=false;
  }
  date.oninput=reset;

  function inspect(event,entryId,action,description){
    const reason=node("input"),field=node("label",w.reason);
    reason.name="reason";
    reason.required=true;
    reason.minLength=3;
    reason.maxLength=180;
    field.append(reason);
    const key=crypto.randomUUID();
    const cancel=button("cancel",w.cancel,()=>{review.replaceChildren();list.hidden=false;download.hidden=false;search.focus();});
    const confirm=button("confirm",w.confirm,async()=>{
      if(request) return;
      const payload={eventId:event.eventId,entryId,revision:event.revision,action};
      if(action==="unlink"){
        reason.value=reason.value.trim();
        if(!reason.reportValidity() || reason.value.length<3){reason.focus();return;}
        payload.reason=reason.value;
      }
      const task=request=new AbortController();
      status.textContent=w.save;
      date.disabled=search.disabled=cancel.disabled=confirm.disabled=reason.disabled=true;
      try{
        const response=await apiFetch(route("invoice-matches"),{method:"POST",signal:task.signal,redirect:"error",
          headers:{"Content-Type":"application/json","Idempotency-Key":key},body:JSON.stringify(payload)});
        if(task!==request) return;
        reset();
        if(response.ok) await load(page);
        else status.textContent=response.status===409?w.conflict:w.fail;
      }catch{
        if(task===request){reset();status.textContent=w.fail;}
      }
    });
    list.hidden=true;
    download.hidden=true;
    review.replaceChildren(node("h4",[w[action],event.number,event.date,money(event.amountMinor)].join(" · ")),
      node("p",description),node("p",w.entry+" "+entryId));
    if(action==="unlink") review.append(field);
    review.append(confirm,cancel);
    (action==="unlink"?reason:confirm).focus();
  }

  function draw(){
    list.replaceChildren();
    download.hidden=!events.length;
    if(!events.length) status.textContent=w.empty;
    for(const event of events){
      const card=node("article");
      card.dataset.state=event.state;
      const methods=event.lines.map(line=>(w[line.method]??line.method)+" "+money(line.amountMinor)).join(" · ");
      card.append(node("h4",[event.number,event.establishment,event.pointOfSale,w[event.kind],money(event.amountMinor)].join(" · ")),
        node("p",methods),node("strong",w[event.state]));
      if(event.state==="matched"){
        card.append(node("p",w.entry+" "+event.entryId),button("unlink",w.unlink,()=>inspect(event,event.entryId,"unlink",methods)));
      }else{
        if(!event.candidates.length) card.append(node("p",w.none));
        for(const entry of event.candidates){
          const description=[entry.categoryName,...entry.accounts,new Date(entry.createdAt).toLocaleString(language),entry.note,entry.entryId].filter(Boolean).join(" · ");
          card.append(node("p",description),button("link",w.link,()=>inspect(event,entry.entryId,"link",description)));
        }
        if(event.start) card.append(button("back",w.back,()=>load(page,event.eventId,Math.max(0,event.start-10))));
        if(event.nextCandidateOffset!=null) card.append(button("more",w.more,()=>load(page,event.eventId,event.nextCandidateOffset)));
      }
      list.append(card);
    }
    if(page) list.append(button("previous",w.previous,()=>load(Math.max(0,page-10))));
    if(next!=null) list.append(button("next",w.next,()=>load(next)));
  }

  async function load(offset,eventId,start=0){
    if(request || !date.reportValidity()) return;
    const task=request=new AbortController();
    review.replaceChildren();
    list.hidden=true;
    status.textContent=w.busy;
    const query=eventId?{date:date.value,eventId,candidateOffset:start}:{date:date.value,offset};
    try{
      const response=await apiFetch(route("invoice-matches",query),{signal:task.signal,cache:"no-store",redirect:"error"});
      if(!response.ok) throw Error();
      const data=await response.json();
      if(request!==task) return;
      if(data.date!==date.value || data.currency!==book.currency || data.issuerTaxId!==issuer || !Array.isArray(data.events)) throw Error();
      if(eventId){
        if(data.events.length!==1 || data.events[0].eventId!==eventId) throw Error();
        events=events.map(event=>event.eventId===eventId?{...data.events[0],start}:event);
      }else{
        events=data.events;
        page=offset;
        next=data.nextOffset;
      }
      status.textContent="";
      draw();
      list.hidden=false;
      request=null;
    }catch{
      if(request===task){reset();status.textContent=w.fail;}
    }
  }

  return (scope,data,today)=>{
    if(source===data && book===scope && language===locale()) return;
    reset();
    source=data;
    book=scope;
    language=locale();
    w=labels[language];
    issuer=data?.issuerTaxId;
    box.hidden=!data?.ready;
    box.open=false;
    summary.textContent=w.title;
    guide.textContent=w.guide;
    label.replaceChildren(w.date,date);
    date.value=today??"";
    search.textContent=w.search;
    download.textContent=w.download;
  };
}
