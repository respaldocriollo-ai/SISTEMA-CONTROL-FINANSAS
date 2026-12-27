import {createFilings} from "./fiscal-filings.js";
import {apiFetch} from "./diagnostic-log.js";

const copy={
  es:{title:"Configuración fiscal de Ecuador",guide:"Configura cada titular por separado. Comprueba el régimen y las obligaciones vigentes con tu contador. Esta ficha no valida el RUC, calcula impuestos ni envía declaraciones.",
    state:"Estado",enabled:"Activo",disabled:"Inactivo",revision:"Revisión",effectiveDate:"Vigente desde",regime:"Régimen declarado",activity:"Actividad económica",
    sourceUrl:"Página consultada en www.sri.gob.ec",reason:"Motivo del cambio",active:"Activar el perfil fiscal de este titular",obligations:"Obligaciones revisadas",
    vat:"IVA",income:"Impuesto a la renta",withholding:"Retenciones",ats:"Anexo Transaccional Simplificado (ATS)",
    reviewed:"Confirmo que revisé los datos y la vigencia de este cambio.",save:"Guardar revisión",retry:"Volver a consultar",busy:"Consultando…",saving:"Guardando…",
    saved:"Revisión guardada.",error:"No se pudo comprobar el perfil. Vuelve a consultar antes de guardar.",conflict:"El titular o el perfil cambió. Consulta su versión actual antes de continuar.",
    invalid:"Comprueba las fechas, los campos y el enlace del SRI. Usa una dirección sin parámetros.",last:"Última revisión",off:"Al desactivar se conserva el historial. La revisión mensual sigue disponible."},
  en:{title:"Ecuador tax settings",guide:"Configure each legal entity separately. Check current tax obligations and regime with your accountant. This profile does not validate a tax ID, calculate tax or submit returns.",
    state:"Status",enabled:"Active",disabled:"Inactive",revision:"Revision",effectiveDate:"Effective from",regime:"Declared tax regime",activity:"Economic activity",
    sourceUrl:"Page reviewed on www.sri.gob.ec",reason:"Reason for the change",active:"Enable this entity’s tax profile",obligations:"Reviewed obligations",
    vat:"VAT",income:"Income tax",withholding:"Withholdings",ats:"Simplified transactional annex (ATS)",
    reviewed:"I reviewed the details and effective date of this change.",save:"Save review",retry:"Reload profile",busy:"Loading…",saving:"Saving…",
    saved:"Review saved.",error:"Could not verify the profile. Reload before saving.",conflict:"The entity or profile changed. Reload the latest version before continuing.",
    invalid:"Check dates, fields and the SRI link. Use an address without query parameters.",last:"Last review",off:"Turning off this profile preserves its history. Monthly reviews remain available."}
};
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
const codes=["vat","income","withholding","ats"];
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Guayaquil"}).format(new Date());

export function createFiscalProfile(anchor){
  const panel=node("details"),heading=node("summary"),guide=node("p"),identity=node("h4"),status=node("p");
  const body=node("div"),retry=node("button");
  panel.id="fiscal-profile";
  panel.hidden=true;
  status.setAttribute("role","status");
  retry.type="button";
  panel.append(heading,identity,guide,status,body,retry);
  anchor.after(panel);
  const filings=createFilings(panel);
  let currentBook;
  let language,holder,path,controller,w;
  function stop(){
    controller?.abort();
    controller=null;
    body.replaceChildren();
    status.textContent="";
    retry.hidden=true;
  }
  function render(data){
    const form=node("form"),settings=node("fieldset"),choices=node("fieldset");
    const add=(parent,key,type="text",min=0,max=0,value="")=>{
      const label=node("label"),field=node("input");
      field.type=type;
      field.name=key;
      if(type==="checkbox"){
        label.className="profile-choice";
        label.append(field,node("span",w[key]));
        field.checked=!!value;
      }else{
        field.required=true;
        if(min) field.minLength=min;
        if(max) field.maxLength=max;
        field.value=value;
        label.append(node("span",w[key]),field);
      }
      parent.append(label);
      return field;
    };
    const info=data.profile;
    const overview=node("p",[w.state,data.enabled?w.enabled:w.disabled,w.revision+" "+data.revision,data.effectiveDate].filter(Boolean).join(" · "));
    overview.dataset.revision=data.revision;
    body.replaceChildren(overview);
    if(info) body.append(node("p",w.last+" · "+new Date(info.reviewedAt).toLocaleString(language)));
    const active=add(form,"active","checkbox",0,0,data.enabled);
    const date=add(form,"effectiveDate","date",0,0,today());
    date.min=data.effectiveDate??"1900-01-01";
    date.max=today();
    const regime=add(settings,"regime","text",2,100,info?.regime);
    const activity=add(settings,"activity","text",2,160,info?.activity);
    const source=add(settings,"sourceUrl","url",1,300,info?.sourceUrl);
    source.placeholder="https://www.sri.gob.ec/impuesto-renta";
    choices.append(node("legend",w.obligations));
    const obligations=codes.map(key=>add(choices,key,"checkbox",0,0,info?.obligations.includes(key)));
    settings.append(choices);
    const warning=node("p",w.off);
    form.append(settings,warning);
    const reason=add(form,"reason","text",3,180);
    const reviewed=add(form,"reviewed","checkbox");
    reviewed.required=true;
    const save=node("button",w.save);
    save.type="submit";
    form.append(save);
    body.append(form);
    function update(){
      settings.disabled=settings.hidden=!active.checked;
      warning.hidden=!data.enabled || active.checked;
      save.disabled=!active.checked && !data.enabled;
    }
    update();
    active.onchange=update;
    form.oninput=event=>{if(event.target!==reviewed) reviewed.checked=false;};
    form.onsubmit=async event=>{
      event.preventDefault();
      if(controller || !reviewed.checked || save.disabled) return;
      const payload={revision:data.revision,holderVersion:data.holderVersion,enabled:active.checked,
        effectiveDate:date.value,reason:reason.value.trim(),reviewed:true};
      if(active.checked) Object.assign(payload,{regime:regime.value.trim(),activity:activity.value.trim(),
        sourceUrl:source.value.trim(),obligations:obligations.filter(el=>el.checked).map(el=>el.name)});
      const task=controller=new AbortController();
      status.textContent=w.saving;
      form.inert=true;
      try{
        const response=await apiFetch(path,{method:"POST",signal:task.signal,redirect:"error",
          headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(payload)});
        if(controller!==task) return;
        if(response.status===400){
          status.textContent=w.invalid;
          form.inert=false;
          reviewed.checked=false;
          controller=null;
          return;
        }
        if(!response.ok) throw Error(response.status===409?"conflict":"error");
        filings(currentBook,holder,language);
        await load(true);
      }catch(error){
        if(controller===task){
          stop();
          status.textContent=error.message==="conflict"?w.conflict:w.error;
          retry.hidden=false;
        }
      }
    };
  }
  async function load(saved=false){
    stop();
    if(panel.hidden || !panel.open) return;
    const task=controller=new AbortController();
    status.textContent=w.busy;
    try{
      const response=await apiFetch(path,{cache:"no-store",signal:task.signal,redirect:"error"});
      if(!response.ok) throw Error();
      const data=await response.json();
      if(controller!==task) return;
      if(data.holderId!==holder.id || data.taxIdentifier!==holder.taxIdentifier || !data.holderVersion ||
         !Number.isSafeInteger(data.revision) || typeof data.enabled!=="boolean" || !!data.profile!==data.enabled) throw Error();
      render(data);
      status.textContent=saved?w.saved:"";
      controller=null;
    }catch{
      if(controller===task){stop();status.textContent=w.error;retry.hidden=false;}
    }
  }
  panel.ontoggle=()=>load();
  retry.onclick=()=>load();
  return (book,entity,locale)=>{
    stop();
    panel.open=false;
    language=locale;
    w=copy[locale];
    holder=entity;
    panel.hidden=anchor.hidden || !book || !holder || holder.country!=="EC" || !!holder.archivedAt ||
      !/^\d{13}$/.test(holder.taxIdentifier??"") || !["owner","administrator"].includes(book.role);
    identity.textContent="";
    currentBook=book;
    filings(book,holder,language);
    if(panel.hidden) return;
    path="/api/v1/families/"+encodeURIComponent(book.familyId)+"/legal-entities/"+encodeURIComponent(holder.id)+"/fiscal-profile";
    heading.textContent=w.title+" · "+holder.name;
    identity.textContent=holder.name+" · "+holder.taxIdentifier;
    guide.textContent=w.guide;
    retry.textContent=w.retry;
  };
}
