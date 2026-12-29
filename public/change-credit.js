import {parseAmount,formatAmount} from "./journal.js";

const handlers=new WeakMap();
export function appendChange(form,data){
  return handlers.get(form)?.(data) ?? true;
}

// Optional extension of a single cash receipt. The journal continues to take
// the price of the service. Only the amount actually left on account is owed.
export function createChangeCredit(locale){
  const form=document.getElementById("entry");
  if(!form)return ()=>{};
  const f=form.elements;
  const box=document.createElement("details");
  box.id="change-credit";
  box.innerHTML=`<summary></summary>
    <label><span></span><select name="changeMode" data-help-key="changeMode"></select></label>
    <label><span></span><input inputmode="decimal" maxlength="19" name="tender" data-help-key="tender"></label>
    <label><span></span><input maxlength="32" name="changeRef" data-help-key="changeRef" autocapitalize="characters"></label>
    <p role="status"></p>`;
  document.getElementById("second-payment").after(box);
  const [title,mode,amount,ticket,status]=box.children;
  const select=mode.querySelector("select"),value=amount.querySelector("input"),ref=ticket.querySelector("input");
  const t=(es,en)=>locale()==="es"?es:en;
  let book,language,lastAccount;
  function reset(){
    select.value="now";
    ref.value=value.value=status.textContent="";
    box.open=false;
  }
  function show(data){
    if(!book)return true;
    const active=f.kind.value==="income" && f.method.value==="cash" && !f.mixed.checked;
    if(!active || lastAccount!==f.cash.value){
      reset();
      lastAccount=f.cash.value;
    }
    box.hidden=!active;
    if(!active)return true;
    if(language!==locale()){
      language=locale();
      const chosen=select.value;
      title.textContent=t("Cambio y saldo a favor","Change and credit");
      mode.firstChild.textContent=t("¿Qué hacer con el cambio?","How to handle change");
      select.replaceChildren(new Option(t("Entregar ahora","Return now"),"now"),
        new Option(t("Dejar a favor","Hold as credit"),"hold"),new Option(t("Usar saldo anterior","Apply prior credit"),"apply"));
      select.value=chosen||"now";
      ticket.firstChild.textContent=t("Referencia del vale","Ticket reference");
    }
    const apply=select.value==="apply",normal=select.value==="now";
    amount.firstChild.textContent=apply?t("Saldo que usará hoy","Credit to use"):t("Efectivo recibido","Cash received");
    ticket.hidden=normal;
    const total=parseAmount(f.amount.value,book.currency),entered=parseAmount(value.value,book.currency);
    status.textContent="";
    if(normal&&!value.value)return true;
    const error=(input,text)=>{
      status.textContent=text;
      if(data){box.open=true;input.focus();}
      return false;
    };
    if(!total || !entered)return error(value,t("Escribe el importe y el valor de esta opción.","Enter the price and the amount here."));
    const delta=apply?-BigInt(entered):BigInt(entered)-BigInt(total);
    if(apply ? -delta>BigInt(total) : delta<0n||(!normal&&delta===0n))
      return error(value,apply?t("El saldo aplicado supera el precio.","Credit exceeds price."):t("Comprueba el efectivo recibido.","Check the cash received."));
    status.textContent=(apply?t("Cobrar en efectivo","Cash to collect"):normal?t("Entregar ahora","Return now"):t("Queda a favor","Credit owed"))+
      " · "+formatAmount(apply?BigInt(total)+delta:delta,locale(),book.currency);
    if(!normal){
      if(!box.open && data){
        box.open=true;
        status.textContent=t("Confirma el cambio antes de registrar.","Review change before posting.");
        return false;
      }
      const reference=ref.value.trim().toUpperCase();
      if(!/^[A-Z0-9_-]{3,32}$/.test(reference)) {
        status.textContent+=t(" · Usa un código de 3 a 32 letras o números, sin datos personales."," · Use a 3–32 character code without personal data.");
        if(data){box.open=true;ref.focus();}
        return false;
      }
      if(data)data.change={reference,deltaMinor:String(delta)};
    }
    return true;
  }
  handlers.set(form,show);
  form.addEventListener("entry-saved",()=>{reset();show();});
  for(const event of ["input","change"])form.addEventListener(event,()=>show());
  box.addEventListener("toggle",()=>{
    if(!box.open && value.value){
      title.textContent=t("Cambio y saldo a favor · Revisar","Change and credit · Review");
    }else title.textContent=t("Cambio y saldo a favor","Change and credit");
  });
  return next=>{
    if(next!==book)reset();
    book=next;
    box.hidden=!book;
    if(book)show();
  };
}
