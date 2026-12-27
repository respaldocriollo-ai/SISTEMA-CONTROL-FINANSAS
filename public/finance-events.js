import {contractStatementPanel} from "./contract-statement.js";
import { apiFetch } from "./diagnostic-log.js";
import { loadAccountPages } from "./book-pages.js";

function node(tag,text="") {
  const el=document.createElement(tag);
  el.textContent=text;
  return el;
}
function focus(el) {
  el.tabIndex=-1;
  el.focus();
}
function button(parent,text,click) {
  const el=node("button",text);
  el.type=click?"button":"submit";
  if(click) el.addEventListener("click",click);
  parent.append(el);
  return el;
}

// Signed changes in minor units. Only the server creates accounting entries.
export function impact(kind,event,reverse=false) {
  const principal=BigInt(event.principalMinor), costs=BigInt(event.interestMinor)+BigInt(event.feeMinor);
  const total=principal+costs, direction=kind==="lent"?-1n:1n, sign=reverse?-1n:1n;
  const [balance,cash,result]={
    disbursement:[total,total*direction,0n],
    payment:[-principal,-total*direction,-costs*direction],
    charge:[total,0n,-total],
    purchase:[total,0n,-total],
    refund:[-total,0n,total],
  }[event.operation];
  return {total,balance:balance*sign,cash:cash*sign,result:result*sign};
}

export function createFinanceEvents(locale,parseAmount,formatAmount,route,lock,onChange) {
  const element=node("section");
  element.id="finance-events";
  element.hidden=true;
  element.setAttribute("aria-labelledby","finance-events-title");
  let current;
  function reset() {
    current?.abort.abort();
    current=null;
    element.hidden=true;
    element.replaceChildren();
  }
  async function open(book,today,row,trigger,saved=false) {
    reset();
    const context={book,today,row,trigger,abort:new AbortController()};
    current=context;
    const active=()=>current===context;
    const request=url=>apiFetch(url,{signal:context.abort.signal});
    const path="finance/contracts/"+encodeURIComponent(row.id)+"/events";
    const t=(es,en)=>locale()==="es"?es:en;
    const money=value=>formatAmount(String(value),locale(),book.currency);
    const card=row.kind==="card", lent=row.kind==="lent";
    const writable=!row.readOnly && !row.archivedAt && ["owner","administrator"].includes(book.role);
    const labels={
      disbursement:t("Desembolso","Disbursement"),payment:lent?t("Cobro","Collection"):t("Pago","Payment"),
      purchase:t("Compra","Purchase"),charge:t("Intereses y comisiones","Interest and fees"),
      refund:t("Devolución","Refund"),reverse:t("Reverso","Reversal"),
      principalMinor:card?t("Importe","Amount"):t("Capital","Principal"),interestMinor:t("Intereses","Interest"),
      feeMinor:t("Comisiones","Fees"),cash:t("Efectivo","Cash"),transfer:t("Transferencia","Transfer"),deposit:t("Depósito","Deposit"),
    };
    const balanceLabel=lent?t("Por cobrar","Receivable"):t("Por pagar","Payable");
    const heading=node("h4",t("Movimientos","Transactions")+" · "+row.name);
    heading.id="finance-events-title";
    const message=node("p"),header=node("div"),actions=node("div"),editor=node("div"),history=node("div"),summary=node("strong");
    message.setAttribute("role","status");
    actions.className=header.className="contract-tools";
    button(header,t("Actualizar movimientos","Refresh transactions"),()=>open(book,today,row,trigger));
    button(header,t("Cerrar movimientos","Close transactions"),()=>{reset();if(trigger.isConnected) trigger.focus();else document.querySelector("#finance-contracts > summary").focus();});
    const notice=node("p",!writable?t("Solo consulta. Puedes revisar el historial sin modificarlo.","Read only. You can view the history without making changes."):t("Cada movimiento confirmado actualiza tus cuentas. No lo registres otra vez en el diario.","Each confirmed transaction updates your accounts. Do not record it again in the journal."));
    element.replaceChildren(heading,node("p",row.counterparty),summary,notice,header,message,actions,editor,history);
    element.hidden=false;
    focus(heading);
    const loading=t("Cargando…","Loading…");
    const loadError=t("No se pudo cargar. Actualiza los movimientos.","Could not load. Refresh transactions.");
    const savedLabel=t("Movimiento registrado.","Transaction posted.");
    message.textContent=loading;
    let balance,drawn,sequence,cursor,accounts=[],events=[],pending;
    const accountName=id=>accounts.find(a=>a.id===id)?.name||id;
    const reversed=new Set();
    const components=["principalMinor","interestMinor","feeMinor"];
    function describe(event) {
      const parts=components.filter(k=>BigInt(event[k])).map(k=>labels[k]+" · "+money(event[k]));
      if(event.method) parts.push(labels[event.method]);
      for(const key of ["cashId","purchaseId","interestId","feeId"]) if(event[key]) parts.push(accountName(event[key]));
      if(event.obligationId) parts.push(t("Con vencimiento vinculado","Linked to installment"));
      return parts.join(" · ");
    }
    function remaining(purchase) {
      return events.reduce((n,e)=>e.purchaseEventId===purchase.id && !e.reversalOf && !reversed.has(e.id)
        ?n-BigInt(e.principalMinor):n,BigInt(purchase.principalMinor));
    }
    function renderHistory() {
      history.replaceChildren(node("h5",t("Historial","History")));
      if(!events.length) history.append(node("p",t("Aún no hay movimientos.","No transactions yet.")));
      for(const e of events) {
        const article=node("article"),tools=node("div");
        article.dataset.sequence=String(e.sequence);
        tools.className="contract-tools";
        const title=(e.reversalOf?labels.reverse+" · ":"")+labels[e.operation];
        article.append(node("b","#"+e.sequence+" · "+title+" · "+e.effectiveDate),
          node("strong",money(impact(row.kind,e).total)),node("p",describe(e)),
          node("p",t("Registrado","Recorded")+" · "+new Date(e.recordedAt).toLocaleString(locale())));
        if(e.reference) article.append(node("p",t("Referencia","Reference")+" · "+e.reference));
        if(e.reason) article.append(node("p",e.reason));
        if(reversed.has(e.id)) article.append(node("b",t("Revertido","Reversed")));
        else if(writable && !e.reversalOf) {
          if(e.operation==="purchase" && remaining(e)>0n) button(tools,labels.refund,()=>edit("refund",e));
          if(e.operation!=="purchase" || remaining(e)===BigInt(e.principalMinor))
            button(tools,t("Revertir","Reverse"),()=>edit("reverse",e));
          article.append(tools);
        }
        history.append(article);
      }
      if(cursor!=null) button(history,t("Ver anteriores","Load older"),async event=>{
        const older=event.currentTarget;
        older.disabled=true;
        const first=events.length;
        try {
          await loadPage(cursor);
          if(active()) {
            renderHistory();
            focus(history.querySelectorAll("article")[first]||history);
          }
        } catch {
          if(active()) {older.disabled=false;message.textContent=loadError;focus(message);}
        }
      });
    }
    async function loadPage(before) {
      const response=await request(route(path,before?{before}:{}));
      if(!response.ok) throw Error();
      const data=await response.json();
      if(data.currency!==book.currency || !Array.isArray(data.events)) throw Error();
      if(!before) {
        balance=BigInt(data.balanceMinor);
        drawn=BigInt(data.drawnMinor);
        sequence=(data.events[0]?.sequence??0)+1;
      }
      cursor=data.nextBefore;
      events.push(...data.events);
      for(const e of data.events) if(e.reversalOf) reversed.add(e.reversalOf);
    }
    async function dueItems() {
      let offset=0;
      const list=[];
      for(;;) {
        const response=await request(route("obligations",{state:"open",contractId:row.id,offset}));
        if(!response.ok) throw Error();
        const data=await response.json();
        if(data.currency!==book.currency) throw Error();
        list.push(...data.obligations.filter(item=>item.contractId===row.id && BigInt(item.remainingMinor)>0n));
        if(data.nextOffset==null) return list;
        if(!Number.isSafeInteger(data.nextOffset) || data.nextOffset<=offset) throw Error();
        offset=data.nextOffset;
      }
    }
    function cancel() {
      editor.replaceChildren();
      actions.hidden=history.hidden=false;
      focus(heading);
    }
    async function edit(operation,original) {
      actions.hidden=history.hidden=true;
      const title=node("h5",labels[operation]+" · "+row.name);
      const form=node("form"),review=node("div"),error=node("p");
      error.setAttribute("role","alert");
      editor.replaceChildren(title,error);
      focus(title);
      const reverse=operation==="reverse",pay=operation==="payment";
      let dues=[];
      if(pay) {
        error.textContent=loading;
        try {dues=await dueItems();}
        catch {if(active()){error.textContent=loadError;button(editor,t("Volver","Back"),cancel);}return;}
        if(!active()) return;
        error.textContent="";
      }
      if(original) editor.append(node("p","#"+original.sequence+" · "+labels[original.operation]+" · "+original.effectiveDate+" · "+describe(original)));
      if(reverse && original.obligationId) editor.append(node("p",t("El reverso restituye el importe al vencimiento original.","The reversal restores the amount to the original installment.")));
      if(operation==="refund") editor.append(node("p",t("Por devolver","Refundable")+" · "+money(remaining(original))));
      editor.append(node("p",t("Nunca escribas números de tarjeta, PIN ni códigos de seguridad.","Never enter card numbers, PINs or security codes.")),form,review);
      function field(name,label,attrs={},options) {
        const input=node(options?"select":"input");
        Object.assign(input,{name,required:true,autocomplete:"off"},attrs);
        if(options) {
          input.add(new Option(t("Selecciona…","Select…"),""));
          for(const option of options) input.add(new Option(option.name,option.id));
        }
        const wrapper=node("label");
        wrapper.append(node("span",label),input);
        form.append(wrapper);
        return input;
      }
      const categories=kind=>accounts.filter(a=>a.kind===kind);
      const date=field("effectiveDate",t("Fecha efectiva","Effective date"),{type:"date",value:today,min:original?.effectiveDate||row.startDate,max:today});
      if(dues.length) {
        form.append(node("p",t("Selecciona un vencimiento. Puedes abonar una parte sin superar el saldo ni el capital, los intereses o las comisiones pendientes.","Choose one installment. A partial payment cannot exceed the remaining balance or its outstanding principal, interest or fees.")));
        field("obligationId",t("Vencimiento y saldo","Due date and balance"),{},dues.map((item,i)=>({
          id:item.id,name:"#"+(i+1)+" · "+item.dueDate+" · "+money(item.remainingMinor)+(item.note?" · "+item.note:"")
        })));
      }
      if(pay || operation==="disbursement") {
        field("cashId",t("Cuenta de caja o banco","Cash or bank account"),{},categories("cash"));
        field("method",t("Método de pago","Payment method"),{},["cash","transfer","deposit"].map(id=>({id,name:labels[id]})));
      }
      if(operation==="purchase") field("purchaseId",t("Rubro de compra","Purchase category"),{},categories("expense"));
      const costs=operation==="charge" || (pay && !card);
      if(!reverse) for(const name of components) {
        const principal=name==="principalMinor";
        if(principal?operation==="charge":!costs) continue;
        const amount=field(name,labels[name]+" · "+book.currency,{inputMode:"decimal",maxLength:20,required:!costs});
        if(!principal) {
          const category=field(name.replace("Minor","Id"),t("Rubro","Category")+" · "+labels[name],{},categories(lent?"income":"expense"));
          const toggle=()=>{category.parentElement.hidden=category.disabled=!BigInt(parseAmount(amount.value,book.currency,true)||"0");};
          toggle();
          amount.addEventListener("input",toggle);
        }
      }
      const reason=field("reason",t("Motivo (obligatorio en reversos y fechas anteriores)","Reason (required for reversals and earlier dates)"),{maxLength:180,required:reverse});
      date.addEventListener("change",()=>{reason.required=reverse || date.value<today;});
      field("reference",t("Referencia opcional","Optional reference"),{maxLength:80,required:false});
      button(form,t("Revisar movimiento","Review transaction"));
      button(form,t("Cancelar","Cancel"),cancel);
      function fail(es,en) {
        error.textContent=t(es,en);
        focus(error);
      }
      function preview(event) {
        event.preventDefault();
        if(!active() || form.hidden) return;
        error.textContent="";
        const fields=Object.fromEntries(new FormData(form));
        const payload={currency:book.currency,sequence,effectiveDate:date.value,reason:reason.value.trim(),reference:fields.reference.trim()};
        if((reason.required && !payload.reason) || /[\p{Cc}\p{Cf}]|(?:\p{Nd}[ ./-]*){12}/u.test(payload.reason+payload.reference))
          return fail("Revisa el motivo y la referencia. Omite los números de tarjeta.","Check reason and reference. Omit card numbers.");
        const due=dues.find(item=>item.id===fields.obligationId);
        if(reverse) payload.reversalOf=original.id;
        else {
          payload.operation=operation;
          for(const key of components) {
            payload[key]=parseAmount(fields[key]||"0",book.currency,true);
            if(payload[key]==null) return fail("Revisa los decimales.","Check currency decimals.");
          }
          for(const key of ["cashId","method","purchaseId","interestId","feeId"]) if(fields[key]) payload[key]=fields[key];
          if(original) Object.assign(payload,{purchaseEventId:original.id,purchaseId:original.purchaseId});
          if(due) Object.assign(payload,{obligationId:due.id,obligationRevision:due.revision});
        }
        const change=impact(row.kind,reverse?original:payload,reverse);
        const projected=balance+change.balance;
        if(!change.total || change.total>1000000000000n) return fail("Revisa el importe total.","Check the total amount.");
        if(due && change.total>BigInt(due.remainingMinor)) return fail("Supera el saldo del vencimiento.","Exceeds installment balance.");
        if(operation==="refund" && change.total>remaining(original)) return fail("Supera el importe por devolver.","Exceeds the refundable amount.");
        if(projected<0n || projected>BigInt(row.limitMinor) || (operation==="disbursement" && drawn+change.total>BigInt(row.limitMinor)))
          return fail("Revisa el saldo pendiente y el límite del contrato.","Check outstanding balance and contract limit.");
        form.hidden=true;
        const heading=node("h5",t("Antes de registrar","Before posting")+" · "+money(change.total));
        review.replaceChildren(heading,node("p",date.value+" · "+describe(reverse?original:payload)));
        if(due) review.append(node("p",t("Vencimiento","Due date")+" · "+due.dueDate+" · "+money(due.remainingMinor)+" → "+money(BigInt(due.remainingMinor)-change.total)));
        if(payload.reason) review.append(node("p",payload.reason));
        if(payload.reference) review.append(node("p",payload.reference));
        review.append(node("p",balanceLabel+" · "+money(balance)+" → "+money(projected)),
          node("p",t("Cambio en caja","Cash change")+" · "+money(change.cash)),
          node("p",t("Cambio en el resultado","Change in net result")+" · "+money(change.result)));
        button(review,t("Confirmar registro","Confirm posting"),()=>save(payload));
        button(review,t("Editar","Edit"),()=>{review.replaceChildren();form.hidden=false;error.textContent="";date.focus();});
        focus(heading);
      }
      form.addEventListener("submit",preview);
      async function save(payload) {
        if(!active() || context.saving) return;
        const body=JSON.stringify(payload);
        if(pending?.body!==body) pending={body,key:crypto.randomUUID()};
        context.saving=true;
        lock(true);
        element.querySelectorAll("button").forEach(el=>el.disabled=true);
        let success=false;
        try {
          const response=await apiFetch(route(path),{method:"POST",body,headers:{"Content-Type":"application/json","Idempotency-Key":pending.key}});
          if(!active()) return;
          if(response.status===201) success=true;
          else {
            const {code}=await response.json();
            if(!active()) return;
            if(code==="FINANCE_REFERENCE_CONFLICT") fail("Esa referencia ya está registrada. Verifica el historial.","Reference already posted. Check transaction history.");
            else if(code==="FINANCE_RECONCILED") fail("Esa cuenta ya está conciliada para la fecha elegida.","That account is already reconciled for this date.");
            else if(response.status===409) fail("Actualiza los movimientos y revisa el contrato y sus vencimientos.","Refresh transactions and check the contract and installments.");
            else if(code==="FINANCE_SHARED_CASH") fail("Elige una cuenta fuera de la caja compartida.","Choose an account outside shared cash.");
            else if(code?.startsWith("FINANCE_SCHEDULE_")) fail("Revisa el vencimiento y su desglose pendiente.","Check the installment and its outstanding components.");
            else fail("Verifica los importes, las cuentas y la fecha.","Check amounts, accounts and date.");
          }
        } catch {
          if(active()) fail("Sin confirmación. Reintenta aquí sin cambiar los datos.","No confirmation. Retry here without changing details.");
        } finally {
          if(active()) {
            context.saving=false;
            lock(false);
            element.querySelectorAll("button").forEach(el=>el.disabled=false);
            if(success) {onChange();if(active()) void open(book,today,row,trigger,true);}
            else if(context.changedLanguage) void open(book,today,row,trigger);
          }
        }
      }
    }
    try {
      await Promise.all([loadPage(),loadAccountPages(route("accounts"),request).then(list=>{accounts=list.accounts;})]);
      if(!active()) return;
      message.textContent=saved?savedLabel:"";
      summary.textContent=balanceLabel+" · "+money(balance)+" · "+(card?t("Disponible","Available"):t("Por desembolsar","Undrawn"))+" · "+money(BigInt(row.limitMinor)-(card?balance:drawn));
      history.before(contractStatementPanel({row,today,book,labels,request,path,route,active,parseAmount,money,t}));
      if(writable) for(const op of card?["purchase","charge","payment"]:["disbursement","payment"]) button(actions,labels[op],()=>edit(op));
      renderHistory();
    } catch {
      if(active()) message.textContent=(saved?savedLabel+" ":"")+loadError;
    }
  }
  return {element,open,reset,translate() {
    if(!current) return;
    if(current.saving) {current.changedLanguage=true;return;}
    const {book,today,row,trigger}=current;
    void open(book,today,row,trigger);
  }};
}
