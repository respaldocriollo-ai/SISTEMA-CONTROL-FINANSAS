import {apiFetch} from "./diagnostic-log.js";
import {decimalAmount,buildTablePdf,buildTableXlsx,save as saveFile} from "./report-export.js";

const labels={
  es:{pdf:"PDF de declaraciones",internal:"Control interno · Sin validez como comprobante del SRI",download:"Excel de declaraciones",title:"Declaraciones y pagos",guide:"Registro interno por titular en USD. Elige el período que corresponda según tu revisión. No se envían datos al SRI ni se generan movimientos en el diario.",
    year:"Año",period:"Período",annual:"Anual",first:"Primer semestre",second:"Segundo semestre",obligation:"Obligación",
    vat:"IVA",income:"Impuesto a la renta",withholding:"Retenciones",ats:"ATS",state:"Estado",pending:"Pendiente",prepared:"Preparada",submitted:"Presentada",paid:"Pagada",correction:"Sustitutiva presentada",
    date:"Fecha del estado",amount:"Importe en USD",reference:"Código interno de referencia",hint:"Usa de 3 a 40 letras, números, guiones o guiones bajos. Evita datos personales. Para un pago usa su propia referencia.",
    reviewed:"Verifiqué el titular, el período y los datos registrados.",save:"Guardar estado",run:"Consultar año",history:"Ver historial",more:"Versiones anteriores",edit:"Actualizar",
    empty:"Sin declaraciones registradas para el año.",current:"Últimos estados",version:"Revisión",choose:"Nueva declaración",close:"Cerrar",none:"El perfil no tiene obligaciones seleccionadas.",
    stale:"Los datos cambiaron. Consulta el año otra vez antes de descargar.",
    busy:"Consultando…",saving:"Guardando…",saved:"Estado guardado.",error:"No se pudo verificar el registro. Consulta el año de nuevo.",invalid:"Revisa la fecha, el importe y la referencia.",
    conflict:"La ficha cambió. Vuelve a consultar el año antes de guardar.",required:"Activa y revisa el perfil fiscal del titular para gestionar declaraciones.",recorded:"Registrada"},
  en:{pdf:"Download returns as PDF",internal:"Internal use only · Not an official SRI receipt",download:"Download returns",title:"Returns and payments",guide:"Internal records by entity in USD. Choose the period according to your review. No information is sent to the SRI and no journal entries are created.",
    year:"Year",period:"Period",annual:"Annual",first:"First semester",second:"Second semester",obligation:"Obligation",
    vat:"VAT",income:"Income tax",withholding:"Withholdings",ats:"ATS",state:"Status",pending:"Pending",prepared:"Prepared",submitted:"Filed",paid:"Paid",correction:"Amendment filed",
    date:"Status date",amount:"Amount in USD",reference:"Internal reference",hint:"Enter 3 to 40 letters, digits, hyphens or underscores. Avoid personal details. Use the payment’s own reference.",
    reviewed:"I verified the entity, period and recorded details.",save:"Save status",run:"Review year",history:"View history",more:"Older revisions",edit:"Update",
    empty:"No returns recorded for this year.",current:"Latest statuses",version:"Revision",choose:"New return",close:"Close",none:"No obligations selected in the tax profile.",
    stale:"The data changed. Reload the year before downloading.",
    busy:"Loading…",saving:"Saving…",saved:"Status saved.",error:"Could not verify this record. Reload the year.",invalid:"Check the date, amount and reference.",
    conflict:"The record changed. Reload the year before saving.",required:"Enable and review the entity’s tax profile to manage returns.",recorded:"Recorded"}
};
const next={new:["pending","prepared","submitted"],pending:["prepared","submitted"],prepared:["pending","submitted"],
  submitted:["paid","correction"],paid:["correction"],correction:["correction","paid"]};
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
const button=(text,onclick)=>Object.assign(node("button",text),{type:"button",onclick});
const today=()=>new Intl.DateTimeFormat("sv-SE",{timeZone:"America/Guayaquil"}).format(new Date());
function field(parent,title,name,type="text"){
  const label=node("label",title);
  const input=node(type==="select"?"select":"input");
  if(type!=="select") input.type=type;
  input.name=name;
  label.append(input);
  parent.append(label);
  return input;
}
export function filingAmount(value){
  if(!value) return null;
  if(!/^(0|[1-9]\d{0,10})(?:[.,]\d{1,2})?$/.test(value)) throw Error("invalid");
  const [whole,part=""]=value.split(/[.,]/);
  const minor=BigInt(whole)*100n+BigInt(part.padEnd(2,"0"));
  if(minor>1000000000000n) throw Error("invalid");
  return String(minor);
}

export function filingsFile(data,holder,year,language,format="xlsx"){
  const w=labels[language],seen=new Set();
  if(!w || !["xlsx","pdf"].includes(format) || data.nextBefore!=null || data.holderId!==holder.id || data.year!==year || data.currency!=="USD" ||
     !Array.isArray(data.filings) || !data.filings.length || data.filings.length>60) throw Error();
  const headings=[w.obligation,w.period,w.state,w.date,w.amount,w.reference,w.version,w.recorded+" (UTC)"];
  const rows=[headings];
  for(const item of data.filings){
    const {obligation,period,state,amountMinor}=item,key=obligation+"/"+period;
    if(seen.has(key) || !["vat","income","withholding","ats"].includes(obligation) ||
      !data.obligations.includes(obligation) || !Object.hasOwn(next,state) || state==="new" ||
      !/^\d{4}(-(?:S[12]|0[1-9]|1[0-2]))?$/.test(period) || period.slice(0,4)!==year ||
      !Number.isSafeInteger(item.revision) || item.revision<1 || !Number.isSafeInteger(item.recordedAt) ||
      (amountMinor!==null && (obligation==="ats" || !/^(0|[1-9]\d{0,12})$/.test(amountMinor)))) throw Error();
    const formal=["paid","submitted","correction"].includes(state);
    if(typeof item.date!=="string" || !/^\d{4}-\d{2}-\d{2}$/.test(item.date) ||
      !Number.isFinite(Date.parse(item.date)) || new Date(item.date).toISOString().slice(0,10)!==item.date ||
      (item.reference!=null && (typeof item.reference!=="string" || !/^[\w-]{3,40}$/.test(item.reference) || /\d{10}/.test(item.reference))) ||
      (formal && (!item.reference || (obligation!=="ats" && amountMinor===null))) ||
      (amountMinor!==null && (typeof amountMinor!=="string" || BigInt(amountMinor)>1000000000000n)) ||
      (state==="paid" && (obligation==="ats" || amountMinor==="0"))) throw Error();
    seen.add(key);
    rows.push([w[obligation],period,w[state],item.date,amountMinor===null?"":{decimal:decimalAmount(amountMinor,"USD")},
      item.reference??"",String(item.revision),new Date(item.recordedAt).toISOString()]);
  }
  if(format==="pdf"){
    const header=[[w.internal],[holder.name],[holder.taxIdentifier,year,"USD"],[w.current,String(rows.length-1)]];
    const groups=rows.slice(1).map(([tax,period,state,date,amount,reference,revision,stamp])=>[
      [tax,period,state],[w.date,date,w.amount,amount||"—"],
      [w.reference,reference||"—"],[w.version,revision,w.recorded+" (UTC)",stamp],[" "]
    ]);
    return buildTablePdf(w.title,header,{repeat:header,groups,lineWidth:76});
  }
  return buildTableXlsx(rows,{name:w.title,columns:headings.length,freeze:true,decimalPlaces:2,
    widths:[36,16,26,18,20,36,14,32],summary:{name:year,rows:[[holder.name,holder.taxIdentifier],[w.guide]]}});
}

export function createFilings(anchor){
  const panel=node("details"),heading=node("summary"),guide=node("p"),status=node("p"),query=node("form");
  const year=field(query,"","year","number"),run=node("button");
  year.min="1900";
  year.required=true;
  run.type="submit";
  query.append(run);
  const editor=node("div"),history=node("div"),list=node("div");
  panel.id="fiscal-filings";
  status.setAttribute("role","status");
  panel.append(heading,guide,query,status,editor,history,list);
  anchor.after(panel);
  let path,holder,w,language,request,data;
  function clear(){
    request?.abort();
    request=null;
    data=null;
    for(const el of [editor,history,list]){el.replaceChildren();el.inert=false;}
    status.textContent="";
    year.disabled=run.disabled=false;
  }
  function card(item){
    const el=node("article");
    el.append(node("h4",[w[item.obligation],item.period,w[item.state]].join(" · ")),
      node("p",[item.date,item.amountMinor==null?null:"USD "+decimalAmount(item.amountMinor,"USD"),item.reference].filter(Boolean).join(" · ")),
      node("p",[w.version+" "+item.revision,w.recorded+" "+new Date(item.recordedAt).toLocaleString(language)].join(" · ")));
    return el;
  }
  async function call(params,payload){
    if(request) return;
    const task=request=new AbortController();
    status.textContent=payload?w.saving:w.busy;
    editor.inert=history.inert=list.inert=run.disabled=true;
    year.disabled=!!payload;
    try{
      const response=await apiFetch(path+(params?"?"+new URLSearchParams(params):""),{signal:task.signal,cache:"no-store",redirect:"error",
        ...(payload?{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":crypto.randomUUID()},body:JSON.stringify(payload)}:{})});
      const result=await response.json();
      if(request!==task) return;
      if(!response.ok) throw Error(response.status===409?"conflict":response.status===422?"required":response.status===400?"invalid":"error");
      if(!payload && (result.holderId!==holder.id || result.year!==year.value || result.currency!=="USD" || !Array.isArray(result.filings))) throw Error();
      status.textContent="";
      return result;
    }catch(error){
      if(task!==request) return;
      if(error.message!=="invalid") clear();
      status.textContent=["conflict","required","invalid"].includes(error.message)?w[error.message]:w.error;
    }finally{
      if(task===request){request=null;editor.inert=history.inert=list.inert=run.disabled=year.disabled=false;}
    }
  }
  async function showHistory(item,before){
    const {obligation,period}=item;
    const result=await call({year:year.value,obligation,period,...(before?{before}:{})});
    if(!result) return;
    history.replaceChildren(node("h4",w.history),button(w.close,()=>history.replaceChildren()));
    for(const row of result.filings) history.append(card(row));
    if(result.nextBefore) history.append(button(w.more,()=>showHistory(item,result.nextBefore)));
    history.querySelector("button").focus();
  }
  function edit(item){
    history.replaceChildren();
    const form=node("form");
    editor.replaceChildren(node("h4",item?w.edit:w.choose),form);
    const obligation=field(form,w.obligation,"obligation","select");
    for(const key of data.obligations) obligation.add(new Option(w[key],key));
    const period=field(form,w.period,"period","select");
    const y=year.value;
    period.add(new Option(w.annual+" "+y,y));
    for(const [i,key] of ["first","second"].entries()) period.add(new Option(w[key]+" "+y,y+"-S"+(i+1)));
    for(let n=1;n<=12;n++){
      const month=y+"-"+String(n).padStart(2,"0");
      period.add(new Option(month,month));
    }
    if(item){
      obligation.value=item.obligation;
      period.value=item.period;
      obligation.disabled=period.disabled=true;
    }
    const state=field(form,w.state,"state","select");
    const date=field(form,w.date,"date","date");
    date.required=true;
    date.max=date.value=today();
    const amount=field(form,w.amount,"amount");
    amount.inputMode="decimal";
    const ref=field(form,w.reference,"reference");
    ref.maxLength=40;
    ref.pattern="[A-Za-z0-9_\\-]{3,40}";
    form.append(node("p",w.hint));
    const reviewed=field(form,w.reviewed,"reviewed","checkbox");
    reviewed.required=true;
    const save=node("button",w.save);
    save.type="submit";
    form.append(save,button(w.close,()=>editor.replaceChildren()));
    function update(){
      const key=obligation.value;
      const current=data.filings.find(row=>row.period===period.value && row.obligation===key);
      const states=next[current?.state??"new"].filter(s=>s!=="paid" || key!=="ats" && BigInt(current.amountMinor??0)>0n);
      state.replaceChildren(...states.map(s=>new Option(w[s],s)));
      date.min=current?.date??(period.value.length===4?y+"-01-01":period.value.includes("S")?y+(period.value.endsWith("1")?"-01-01":"-07-01"):period.value+"-01");
      ref.value="";
      function adjust(){
        ref.required=["submitted","paid","correction"].includes(state.value);
        amount.disabled=amount.parentElement.hidden=key==="ats";
        amount.required=ref.required && !amount.disabled;
        amount.readOnly=state.value==="paid";
        amount.value=current?.amountMinor!=null?decimalAmount(current.amountMinor,"USD"):"";
      }
      state.onchange=adjust;
      adjust();
    }
    obligation.onchange=period.onchange=update;
    update();
    form.oninput=e=>{if(e.target!==reviewed) reviewed.checked=false;};
    form.onsubmit=async e=>{
      e.preventDefault();
      if(request || !reviewed.checked) return;
      const current=data.filings.find(row=>row.period===period.value && row.obligation===obligation.value);
      let amountMinor;
      try{amountMinor=amount.disabled?null:filingAmount(amount.value.trim());}
      catch{status.textContent=w.invalid;amount.focus();return;}
      const result=await call(null,{holderVersion:data.holderVersion,profileRevision:data.profileRevision,
        period:period.value,obligation:obligation.value,revision:current?.revision??0,state:state.value,date:date.value,
        reference:ref.value.trim()||null,amountMinor,reviewed:true});
      if(result) await load(true);
    };
    (item?state:obligation).focus();
  }
  async function load(saved=false){
    clear();
    if(panel.hidden || !panel.open || !year.reportValidity()) return;
    const result=await call({year:year.value});
    if(!result) return;
    data=result;
    if(saved) status.textContent=w.saved;
    if(data.obligations.length) list.append(button(w.choose,()=>edit()));
    else list.append(node("p",w.none));
    if(data.filings.length) for(const format of ["xlsx","pdf"]) list.append(button(format==="pdf"?w.pdf:w.download,async()=>{
      const snapshot=data;
      if(!snapshot || request || !panel.open || panel.hidden) return;
      const latest=await call({year:year.value});
      if(!latest || data!==snapshot || !panel.open || panel.hidden) return;
      if(JSON.stringify(snapshot)!==JSON.stringify(latest)){
        clear();
        status.textContent=w.stale;
        return;
      }
      try{saveFile(filingsFile(latest,holder,year.value,language,format),"EC-"+year.value+"-estados."+format);}
      catch{status.textContent=w.error;}
    }));
    list.append(node("h4",w.current));
    if(!data.filings.length) list.append(node("p",w.empty));
    for(const item of data.filings){
      const el=card(item);
      if(data.obligations.includes(item.obligation)) el.append(button(w.edit,()=>edit(item)));
      el.append(button(w.history,()=>showHistory(item)));
      list.append(el);
    }
  }
  panel.ontoggle=()=>load();
  year.oninput=clear;
  query.onsubmit=e=>{e.preventDefault();void load();};
  return (book,entity,locale)=>{
    clear();
    holder=entity;
    language=locale;
    w=labels[locale];
    panel.open=false;
    panel.hidden=anchor.hidden;
    heading.textContent="";
    if(panel.hidden) return;
    path="/api/v1/families/"+encodeURIComponent(book.familyId)+"/legal-entities/"+encodeURIComponent(holder.id)+"/fiscal-filings";
    heading.textContent=w.title+" · "+holder.name;
    guide.textContent=w.guide;
    year.parentElement.firstChild===year?year.before(w.year):year.parentElement.firstChild.textContent=w.year;
    year.value=year.max=today().slice(0,4);
    run.textContent=w.run;
  };
}
