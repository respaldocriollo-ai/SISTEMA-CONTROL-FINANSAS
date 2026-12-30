import {freeSupplies} from "./visit-supplies.js";
import {showSaved} from "./save-feedback.js";
import {apiFetch} from "./diagnostic-log.js";
import {formatAmount,parseAmount} from "./journal.js";

function el(tag,text){
  const item=document.createElement(tag);
  if(text)item.textContent=text;
  return item;
}
function field(form,name,title,type="select"){
  const label=el("label"),control=el(type==="select"?"select":"input");
  if(type!=="select")control.type=type;
  control.name=control.dataset.helpKey=name;
  label.append(el("span",title),control);
  form.append(label);
  return control;
}
export function visitAdjustments(panel,container,book,cash,today,locale,signal){
  const t=(es,en)=>locale()==="es"?es:en;
  const money=v=>formatAmount(String(v),locale(),book.currency);
  const methods={cash:t("Efectivo","Cash"),transfer:t("Transferencia","Transfer"),deposit:t("Depósito","Deposit"),
    debit_card:t("Tarjeta de débito","Debit card"),credit_card:t("Tarjeta de crédito","Credit card"),other:t("Otro","Other")};
  const labels={method:t("Cambiar método de pago","Change payment method"),refund:t("Anular y devolver todo","Cancel and refund in full"),
    defer:t("Reprogramar sin devolver","Reschedule without refund")};
  const card=el("details"),filter=el("form"),result=el("div"),status=el("p");
  card.id="visit-adjustments";
  status.setAttribute("role","status");
  card.append(el("summary",t("Corregir, devolver o reprogramar","Correct, refund or reschedule")),filter,status,result);
  const pending=el("details"),search=el("form"),matches=el("div"),notice=el("p");
  pending.id="visit-tickets";
  notice.setAttribute("role","status");
  const query=field(search,"visitSearch",t("Buscar por anotación o código","Search by label or code"),"search");
  query.maxLength=80;
  search.append(el("button",t("Buscar pendientes","Find pending visits")));
  const outcome=el("p");outcome.setAttribute("role","status");
  pending.append(el("summary",t("Códigos de consulta","Visit codes")),search,outcome,notice,matches);
  container.prepend(card,pending);
  const account=field(filter,"visitCash",t("Caja o profesional","Cash account or professional"));
  if(cash.length!==1)account.add(new Option(t("Elige la caja","Choose account"),""));
  for(const a of cash)account.add(new Option(a.name,a.id));
  account.required=true;
  const mode=field(filter,"visitTask",t("¿Qué necesitas?","What do you need?"));
  mode.add(new Option(t("Revisar cobros","Review payments"),"list"));
  mode.add(new Option(t("Usar una atención ya pagada","Use a prepaid visit"),"redeem"));
  const date=field(filter,"date",t("Día del cobro","Payment date"),"date");
  date.value=date.max=today;
  const code=field(filter,"serviceCode",t("Código de reprogramación","Rescheduling code"),"text");
  code.placeholder="RP-…";code.maxLength=15;code.autocomplete="off";
  const find=el("button");filter.append(find);
  let seq=0,busy=false,retry,lookup=0;
  function resetSearch(){
    lookup++;
    matches.replaceChildren();
    notice.textContent="";
  }
  async function loadPending(cursor={}){
    if(!cursor.before)resetSearch();
    const version=++lookup;
    notice.textContent=t("Consultando…","Loading…");
    try{
      const res=await apiFetch("/api/v1/books/"+encodeURIComponent(book.id)+"/cash-activity?"+
        new URLSearchParams({familyId:book.familyId,mode:"tickets"}),{method:"POST",
          headers:{"content-type":"application/json"},body:JSON.stringify({query:query.value.trim(),...cursor})});
      const data=await res.json();
      if(signal.aborted||lookup!==version)return;
      if(!res.ok)throw Error();
      matches.querySelector(".more-tickets")?.remove();
      for(const ticket of data.tickets){
        const row=el("details");
        row.append(el("summary",ticket.label+" · "+ticket.account+" · "+money(ticket.amountMinor)),
          el("p",ticket.reference+" · "+ticket.category+" · "+ticket.day),
          el("p",ticket.scheduled?t("Fecha prevista ","Planned date ")+ticket.scheduled:t("Fecha por acordar","Date to be agreed")));
        const use=el("button",t("Usar este código","Use this code"));
        row.append(use);
        use.onclick=()=>{
          if(busy)return;
          clear();account.value=ticket.accountId;
          if(!account.value){notice.textContent=t("Actualiza tus permisos de caja.","Refresh your account permissions.");return;}
          mode.value="redeem";code.value=ticket.reference;
          clear();pending.open=false;card.open=true;
          filter.hidden=true;
          redeem(ticket);
          result.scrollIntoView({block:"center"});
        };
        resolution(row,{...ticket,payments:JSON.parse(ticket.lines)});
        matches.append(row);
      }
      notice.textContent=matches.childElementCount?t("Pendientes de usar","Pending visits"):
        query.value.trim()?t("Sin coincidencias. Prueba otra referencia.","No matches. Try another reference."):
        t("No hay códigos pendientes en tus cajas.","No pending codes in your accounts.");
      if(data.more){
        const last=data.tickets.at(-1),more=el("button",t("Ver más","Show more"));
        more.className="more-tickets";
        more.onclick=()=>loadPending({before:last.stamp,afterId:last.entryId});
        matches.append(more);
      }
    }catch{if(!signal.aborted&&lookup===version)notice.textContent=failure;}
  }
  search.onsubmit=e=>{e.preventDefault();void loadPending();};
  query.oninput=resetSearch;
  pending.ontoggle=()=>{outcome.textContent="";if(pending.open)void loadPending();else resetSearch();};
  document.addEventListener("open-visit-tickets",()=>{
    if(panel.hidden)return;
    panel.open=true;card.open=false;query.value="";
    if(pending.open)void loadPending();else pending.open=true;
    pending.scrollIntoView({block:"start"});
  },{signal});
  const url=(kind,day,ref="",accountId=account.value)=>"/api/v1/books/"+encodeURIComponent(book.id)+"/cash-activity?"+
    new URLSearchParams({familyId:book.familyId,accountId,date:day,mode:kind,reference:ref});
  function clear(){
    ++seq;filter.hidden=false;result.replaceChildren();status.textContent="";
    const redeem=mode.value==="redeem";
    code.disabled=code.parentElement.hidden=!redeem;
    date.disabled=date.parentElement.hidden=redeem;
    code.required=redeem;date.required=!redeem;
    find.textContent=redeem?t("Comprobar código","Check code"):t("Ver cobros","View payments");
  }
  clear();
  filter.oninput=clear;
  card.ontoggle=()=>{if(!card.open&&filter.hidden)clear();};
  let requestedEntry;
  document.addEventListener("open-visit-adjustments",({detail})=>{
    if(panel.hidden)return;
    pending.open=false;mode.value="list";panel.open=card.open=true;
    if(detail?.accountId)account.value=detail.accountId;
    date.value=detail?.date||today;
    clear();card.scrollIntoView({block:"start"});account.focus({preventScroll:true});
    requestedEntry=detail?.entryId;
    if(detail?.date && account.value)filter.requestSubmit();
  },{signal});
  const failure=t("No se pudo comprobar. Revisa la conexión y vuelve a consultar antes de repetir.",
    "Could not verify. Check your connection and look up the record before retrying.");
  const error=key=>({
    RESOLUTION_UNAVAILABLE:t("Revisa el estado del código, tus permisos, los saldos vinculados y si el día de la devolución está abierto.","Check the code status, permissions, linked balances and whether the refund date is open."),
    SAME_PAYMENT:t("El método sigue igual. Selecciona el pago correcto.","Payment is unchanged. Select the correct method."),
    VISIT_PROTECTED:t("Cobro protegido. Comprueba la factura y usa Reprogramar.","Protected payment. Check the invoice and reschedule."),
    SUPPLY_CONFLICT:t("Se conservó el código. Quita el insumo y búscalo de nuevo para verificar las existencias.","Code preserved. Remove the item and search again to verify stock."),
    VISIT_CLOSED:t("El día ya terminó o la caja está cerrada. Consulta al titular.","This day has ended or is closed. Contact a manager."),
    TICKET_UNAVAILABLE:t("Código incorrecto, ya usado, de otra caja o jornada cerrada.","Wrong, used or out-of-scope code, or day already closed."),
    INVALID_REFERENCE:t("Comprueba el código completo, incluido RP-.","Check the complete code including RP-."),
    VISIT_CONFLICT:t("Este cobro cambió. Consulta de nuevo.","This payment changed. Reload it."),
    LINKED_BALANCE_CONFLICT:t("El cobro tiene un vale o una obligación asociada. Consulta al titular.","Linked credit or obligation. Ask the manager.")
  })[key]??failure;
  function tell(message){status.textContent=message;status.scrollIntoView({block:"nearest"});}
  async function send(path,body,target=status){
    const feedback=message=>{target.textContent=message;target.scrollIntoView({block:"nearest"});};
    if(busy||signal.aborted)return;
    const payload=JSON.stringify(body);
    if(retry?.path!==path||retry.payload!==payload)retry={path,payload,id:crypto.randomUUID()};
    busy=pending.inert=card.inert=true;
    try{
      const res=await apiFetch(path,{method:"POST",headers:{"content-type":"application/json","idempotency-key":retry.id},body:payload});
      const data=await res.json();
      if(signal.aborted)return;
      if(!res.ok)return feedback(error(data.code));
      retry=null;clear();code.value="";
      resetSearch();query.value="";
      if(pending.open)void loadPending();
      const message=body.operation==="discard"?t("Código descartado. Se conservó el dinero sin contar una atención.","Code dismissed. Payment retained without counting a visit."):
        body.operation==="refund_ticket"?t("Devolución registrada. El código quedó anulado. No registres otro egreso.","Refund recorded and code voided. Do not add another expense."):
        data.reference?t("Pago conservado. Guardado en Códigos de consulta","Payment retained. Saved in Visit codes")+" · "+data.reference:
        body.reason==="prepaid"&&!body.operation?t("Atención registrada. Cobro de hoy","Visit recorded. Collected today")+" · "+money(0):
        body.operation==="method"?t("Método corregido. El ingreso total se conserva.","Payment corrected. Total income retained."):
        t("Devolución registrada. Se conserva el cobro original y su reverso.","Refund recorded. Original and reversal retained.");
      if(body.reason==="prepaid"&&!body.operation)
        showSaved(t("¡Atención registrada!","Visit recorded!"),t("Pagada anteriormente · Cobro de hoy ","Previously paid · Collected today ")+money(0));
      feedback(message);
      document.querySelector("#entry").dispatchEvent(new CustomEvent("visit-changed",{
        detail:{stock:!!body.supplies?.length}
      }));
    }catch{if(!signal.aborted)feedback(failure);}
    finally{busy=pending.inert=card.inert=false;}
  }
  function resolution(parent,ticket,discarded=false){
    if(!["owner","administrator"].includes(book.role))return;
    const box=el("details"),form=el("form");
    box.append(el("summary",discarded?t("Devolver un pago descartado","Refund a dismissed payment"):
      t("Cerrar sin atención","Close without visit")),form);
    parent.append(box);
    const action=field(form,"visitResolution",t("Destino del pago","Payment outcome"));
    if(!discarded){
      action.add(new Option(t("Elige una opción","Choose an option"),""));
      action.add(new Option(t("Descartar sin devolución","Dismiss without refund"),"discard"));
    }
    action.add(new Option(t("Registrar devolución","Record refund"),"refund_ticket"));
    action.required=true;
    const info=el("p");
    form.append(info);
    const day=field(form,"visitRefundDay",t("Fecha real de devolución","Actual refund date"),"date");
    day.min=ticket.day;day.max=day.value=today;
    const proof=field(form,"visitProof",t("Referencia del reintegro o ajuste","Refund or adjustment reference"),"text");
    proof.minLength=3;proof.maxLength=120;
    const why=field(form,"visitCloseReason",t("Motivo obligatorio","Required reason"),"text");
    why.required=true;why.minLength=3;why.maxLength=240;
    const verified=field(form,"visitConfirmed","","checkbox");
    verified.required=true;
    const button=el("button");
    form.append(button);
    const split=ticket.payments.map(p=>methods[p.method]+" "+money(p.amountMinor)).join(" + ");
    function display(){
      const refund=action.value==="refund_ticket";
      for(const input of [day,proof]){
        input.parentElement.hidden=input.disabled=!refund;
        input.required=refund;
      }
      info.textContent=!action.value?"":refund?
        t("Registra la salida completa una sola vez por los métodos originales. Verifica el ajuste con tu facturador si existe factura. La aplicación no transfiere dinero ni modifica facturas.",
          "Record the full outflow once using the original payment methods. Check any invoice adjustment with your billing provider. This does not transfer money or change invoices.")+" "+split:
        t("El dinero se conserva. Se retira el código sin contar una atención. Esta acción no reactiva el código.",
          "Keep the funds and remove the code without counting a visit. This does not reactivate the code.");
      verified.parentElement.querySelector("span").textContent=refund?
        t("Ya devolví el total y revisé la facturación","I refunded the full amount and checked billing"):
        t("Confirmo el descarte sin devolver dinero","I confirm closing without refund");
      verified.checked=false;
      button.textContent=action.selectedOptions[0].textContent;
      button.hidden=verified.parentElement.hidden=why.parentElement.hidden=!action.value;
    }
    action.onchange=display;display();
    day.oninput=proof.oninput=why.oninput=()=>{verified.checked=false;};
    form.onsubmit=e=>{
      e.preventDefault();
      const refund=action.value==="refund_ticket",dateValue=refund?day.value:today;
      if(!action.value||!verified.checked||!form.reportValidity())return;
      if(!confirm([button.textContent,ticket.label,ticket.reference,money(ticket.amountMinor),dateValue,
        refund?split:"",why.value.trim()].filter(Boolean).join("\n")))return;
      void send(url("adjustments",dateValue,"",ticket.accountId),
        {entryId:ticket.entryId,operation:action.value,confirmed:true,evidence:refund?proof.value.trim():"",reason:why.value.trim()},
        pending.contains(parent)?outcome:status);
    };
  }
  function redeem(ticket){
    const form=el("form");
    if(ticket.label){
      const back=el("button",t("Volver a pendientes","Back to pending visits"));
      back.type="button";
      back.onclick=()=>{
        if(busy)return;
        clear();card.open=false;pending.open=true;
        pending.scrollIntoView({block:"start"});
      };
      form.append(back,el("p",ticket.label+" · "+ticket.account+" · "+ticket.reference));
    }
    form.append(el("strong",ticket.category+" · "+ticket.day+" · "+money(ticket.amountMinor)),
      el("p",t("Ya pagada. Se registrará una atención por ","Prepaid. This visit collects ")+money(0)+
        (ticket.scheduled?t(" · Fecha prevista "," · Planned date ")+ticket.scheduled:"")));
    const note=field(form,"visitNote",t("Observación opcional","Optional note"),"text");note.maxLength=240;
    const picker=freeSupplies(form,locale,book,account,{value:ticket.categoryId},{value:today},note,"redeem-supplies");
    form.append(el("button",t("Registrar atención sin volver a cobrar","Record visit without charging again")));
    form.onsubmit=e=>{
      e.preventDefault();
      const body={reason:"prepaid",reference:ticket.reference,categoryId:ticket.categoryId,note:note.value.trim()};
      if(!picker.append(body))return;
      if(confirm(ticket.reference+" · "+t("¿Ya se realizó la atención? Se usará el saldo completo.","Was the service provided? This uses the full credit.")))
        void send(url("visits",today),body);
    };
    result.append(form);
  }
  function row(r){
    const box=el("details");
    const time=new Date(r.at).toLocaleTimeString(locale(),{timeZone:book.timeZone,hour:"2-digit",minute:"2-digit"});
    box.append(el("summary",time+" · "+r.category+" · "+money(r.amountMinor)),
      el("p",r.payments.map(p=>methods[p.method]+" "+money(p.amountMinor)).join(" + ")),
      el("p",t("Referencia ","Reference ")+r.id.slice(-8)+(r.note?" · "+r.note:"")));
    result.append(box);
    if(r.operation){
      box.append(el("strong",labels[r.operation]+" · "+r.changedBy),el("p",r.reason),
        el("p",new Date(r.changedAt).toLocaleString(locale(),{timeZone:book.timeZone})));
      if(r.label)box.append(el("p",r.label));
      if(r.reference){
        const state=r.refundedOn?t("Devuelto","Refunded"):r.discardedOn?t("Descartado","Dismissed"):r.used?t("Usado","Used"):t("Pendiente","Pending");
        box.append(el("b",r.reference+" · "+state+(r.scheduled?" · "+r.scheduled:"")));
        if(r.discardedOn)box.append(el("p",t("Descarte","Dismissal")+" · "+r.discardedOn+" · "+r.discardReason));
        if(r.refundedOn)box.append(el("p",[t("Devolución","Refund"),r.refundedOn,r.refundReason,r.refundEvidence].filter(Boolean).join(" · ")));
        else if(r.discardedOn)resolution(box,{...r,accountId:account.value,entryId:r.id,day:r.discardedOn},true);
      }
      return;
    }
    if(r.reversed||r.closed||date.value!==today){
      box.append(el("p",r.reversed?t("Cobro anulado","Reversed payment"):t("Solo consulta. Día terminado o caja cerrada.","Read only. Past day or drawer closed.")));
      return;
    }
    const form=el("form");box.append(form);
    const invoice=field(form,"visitInvoice",t("¿Ya se emitió factura?","Invoice issued?"));
    invoice.add(new Option(t("Comprueba antes de seguir","Check before continuing"),""));
    invoice.add(new Option(t("Sí, ya se facturó","Yes, invoiced"),"yes"));
    invoice.add(new Option(t("No se ha facturado","Not invoiced"),"no"));
    invoice.required=true;
    if(r.invoiced){invoice.value="yes";invoice.disabled=true;}
    const warning=el("p");form.append(warning);
    const op=field(form,"visitOperation",t("Acción","Action"));
    op.required=true;
    const method=field(form,"visitMethod",t("Método correcto","Correct method"));
    const second=field(form,"visitSecond",t("Segundo método si el pago es mixto","Second method for split payment"));
    second.add(new Option(t("Sin segundo pago","No second payment"),""));
    method.add(new Option(t("Selecciona el método","Choose method"),""));
    for(const [key,name] of Object.entries(methods)){
      method.add(new Option(name,key));second.add(new Option(name,key));
    }
    const part=field(form,"visitPart",t("Importe del segundo pago","Second amount"),"text");
    part.inputMode="decimal";part.maxLength=19;
    const label=field(form,"visitLabel",t("Anotación para encontrar el código","Label to find this code"),"text");
    label.minLength=2;label.maxLength=80;label.placeholder=t("Ej. Turno A-042 · iniciales LM","E.g. Appointment A-042 · initials LM");
    label.autocomplete="off";
    const hint=el("p",t("Se guarda en Códigos de consulta. Usa una referencia interna que puedas reconocer, sin cédula ni datos clínicos.",
      "Saved in Visit codes. Use a recognizable internal reference without identity numbers or clinical data."));
    form.append(hint);
    const when=field(form,"visitScheduled",t("Nueva fecha si ya se conoce","New date if known"),"date");
    when.min=today;
    const reason=field(form,"visitExplanation",t("Motivo obligatorio","Required reason"),"text");
    reason.minLength=3;reason.maxLength=240;
    const preview=el("p"),submit=el("button",t("Revisar y confirmar","Review and confirm"));
    form.append(preview,submit);
    function display(control,on,required=true){
      control.disabled=control.parentElement.hidden=!on;
      control.required=on&&required;
    }
    function update(){
      const action=op.value,change=action==="method",mixed=change&&!!second.value;
      display(op,!!invoice.value);display(method,change);display(second,change,false);display(part,mixed);
      display(label,action==="defer");hint.hidden=action!=="defer";
      label.setCustomValidity(label.value.trim().length<2?t("Escribe una referencia.","Enter a reference."):"");
      display(when,action==="defer",false);display(reason,!!action);
      submit.hidden=preview.hidden=!action;
      reason.setCustomValidity(reason.value.trim().length<3?t("Escribe al menos tres caracteres.","Enter at least three characters."):"");
      const total=Number(r.amountMinor),value=mixed?Number(parseAmount(part.value,book.currency)):0;
      const valid=!mixed||(value>0&&value<total&&second.value!==method.value);
      part.setCustomValidity(valid?"":t("Usa métodos distintos y un importe menor al total.","Choose distinct methods and less than the total."));
      preview.textContent=change?(!valid?t("Comprueba el pago mixto.","Check split payment."):
        [methods[method.value],money(total-value),mixed?methods[second.value]:"",mixed?money(value):""].filter(Boolean).join(" · ")+
        t(". Verifica el nuevo pago y devuelve el anterior antes de confirmar.",". Verify the new payment and return the previous one first.")):
        action==="refund"?t("Confirma solo después de devolver por los métodos originales.","Confirm only after refunding through the original methods.")+" "+money(total):
        t("Conserva el pago completo. El código se guardará automáticamente.","Keep the full payment. The code is saved automatically.");
      return value;
    }
    function reset(){
      op.replaceChildren(new Option(t("Elige qué ocurrió","Select what happened"),""));
      const locked=invoice.value==="yes"||r.linked;
      for(const [key,label] of Object.entries(labels))if(!locked||key==="defer")op.add(new Option(label,key));
      if(locked&&invoice.value)op.value="defer";
      warning.textContent=locked?t("Factura o saldo vinculado. Solo se permite conservar el pago.","Linked invoice or balance. Only rescheduling is available."):
        t("Verifica también las facturas emitidas fuera de Finansas. Omite nombres y datos clínicos.","Check external invoices too. Omit names and clinical data.");
      update();
    }
    invoice.onchange=reset;op.onchange=method.onchange=second.onchange=part.oninput=label.oninput=reason.oninput=update;reset();
    form.onsubmit=e=>{
      e.preventDefault();
      const value=update();
      if(!form.reportValidity()||!op.value)return;
      const data={entryId:r.id,billed:invoice.value==="yes",operation:op.value,reason:reason.value.trim()};
      if(op.value==="defer")data.label=label.value.trim();
      if(op.value==="defer"&&when.value)data.scheduled=when.value;
      if(op.value==="method"){
        const line=(method,amount)=>({accountId:account.value,method,amountMinor:String(amount)});
        data.payments=[line(method.value,Number(r.amountMinor)-value)];
        if(second.value)data.payments.push(line(second.value,value));
      }
      if(confirm([labels[op.value],account.selectedOptions[0].textContent,r.category,money(r.amountMinor),preview.textContent].join("\n")))
        void send(url("adjustments",date.value),data);
    };
  }
  filter.onsubmit=async e=>{
    e.preventDefault();
    if(busy)return;
    clear();
    const token=seq, selected=requestedEntry;
    requestedEntry=undefined;
    try{
      const response=await apiFetch(url("adjustments",mode.value==="redeem"?today:date.value,mode.value==="redeem"?code.value.trim().toUpperCase():""),{cache:"no-store"});
      const data=await response.json();
      if(token!==seq||signal.aborted)return;
      if(!response.ok)return tell(error(data.code));
      if(data.ticket)return redeem(data.ticket);
      tell(t("Atenciones cobradas","Paid visits")+" · "+data.charges.length+(data.more?"+":""));
      if(selected) {
        const match=data.charges.find(item=>item.id===selected);
        if(!match)return tell(t("El cobro no está en la lista de ajustes disponible.","This payment is outside the available adjustments list."));
        row(match);
        result.lastElementChild.open=true;
        result.lastElementChild.scrollIntoView({block:"start"});
      } else data.charges.forEach(row);
    }catch{if(token===seq&&!signal.aborted)tell(failure);}
  };
}
