import { apiFetch as fetch } from "./diagnostic-log.js";
import {currencyCatalog,localizedCurrencyName} from "./currency-catalog.js";

const text={
  es:{
    title:"Crear otra familia",name:"Nombre de la familia",currency:"Moneda del hogar",zone:"Zona horaria",
    hint:"Se creará un hogar independiente con tu usuario como titular. No se copiarán personas, cuentas ni movimientos. La moneda del hogar quedará fija.",
    save:"Crear familia",error:"No se pudo crear el hogar. Comprueba los datos y vuelve a intentarlo.",loading:"Creando hogar…",
    review:"Confirma la creación de este hogar con moneda fija",
  },
  en:{
    title:"Create another family",name:"Family name",currency:"Household currency",zone:"Time zone",
    hint:"A separate household will be created with you as owner. People, accounts and transactions are not copied. The household currency is fixed.",
    save:"Create family",error:"Could not create the household. Check your details and retry.",loading:"Creating household…",
    review:"Confirm creation of this household with a fixed currency",
  },
};

export function createFamilyPanel(locale,refresh) {
  const panel=document.querySelector("#new-family");
  const form=panel.querySelector("form");
  const fields=form.elements;
  const status=panel.querySelector("[role=status]");
  const submit=panel.querySelector("button");
  let language, source, pending, busy=false, message;
  function render() {
    const labels=text[locale()];
    if(language!==locale()) {
      language=locale();
      for(const el of panel.querySelectorAll("[data-family-label]")) el.textContent=labels[el.dataset.familyLabel];
      const current=fields.currency.value || source?.currency || "USD";
      fields.currency.replaceChildren(...currencyCatalog.map(({code})=>new Option(code+" — "+localizedCurrencyName(code,language),code)));
      fields.currency.value=current;
    }
    status.textContent=labels[message]??"";
    submit.disabled=busy;
    for(const control of form.querySelectorAll("input,select")) control.disabled=busy;
  }
  panel.addEventListener("toggle",()=>{if(panel.open) render();});
  form.addEventListener("submit",async event=>{
    event.preventDefault();
    if(busy || source?.role!=="owner") return;
    const owner=source;
    const name=fields.familyName.value.trim();
    const currency=fields.currency.value;
    const timeZone=fields.zone.value;
    if(!name) {message="error"; render(); return;}
    if(!confirm(text[locale()].review+"\n"+name+" · "+currency+" · "+timeZone)) return;
    const body=JSON.stringify({name,currency,timeZone,sourceFamilyId:owner.familyId});
    if(pending?.body!==body) pending={body,key:crypto.randomUUID()};
    busy=true;
    message="loading";
    render();
    try {
      const response=await fetch("/api/v1/families",{method:"POST",headers:{
        "content-type":"application/json","idempotency-key":pending.key,
      },body});
      if(!response.ok) throw Error("FAMILY_FAILED");
      const {book}=await response.json();
      if(owner!==source) return;
      await refresh(book);
    } catch {
      if(owner===source) message="error";
    } finally {
      if(owner===source) { busy=false; render(); }
    }
  });
  return {
    render(){if(panel.open) render();},
    open(book) {
      source=book;
      pending=message=undefined;
      busy=false;
      panel.open=false;
      panel.hidden=book?.role!=="owner";
      form.reset();
      if(panel.hidden) return;
      const zones=new Set([book.timeZone,"UTC",...(Intl.supportedValuesOf?.("timeZone")??[])]);
      fields.zone.replaceChildren(...Array.from(zones,zone=>new Option(zone,zone)));
      fields.zone.value=book.timeZone;
      fields.currency.value=book.currency;
      if(language) render();
    },
  };
}
