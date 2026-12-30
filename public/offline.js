import {profile,derive,unlock,commit,read,remove,registerDevice,unlockDevice} from "./offline-store.js";
import {watchRelease,adaptivePoll,epoch,who,request,prepare,route,bookKey,catalog,localSupplies,serviceSnapshot,offlinePost,sameScope} from "./offline-package.js";
import {decimalAmount,buildTablePdf,buildTableXlsx,save} from "./report-export.js";
import {currencyDigits} from "./currency-catalog.js";
import {portrait} from "./portraits.js";

// A previous service worker can refresh offline.js before learning the new asset names.
// Keep existing encrypted entries and unrelated operations accessible during this upgrade.
const {createVisitSupplies}=await import("./visit-supplies.js").catch(()=>({}));
const $=id=>document.getElementById(id);
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
const group=(...children)=>{const el=node("div");el.className="grid";el.append(...children);return el;};
const field=(text,input)=>{const label=node("label",text);label.append(input);return label;};
const input=(type,props={})=>Object.assign(node("input"),{type,required:true,...props});
const select=rows=>{const el=node("select");el.required=true;el.append(...rows.map(([id,name])=>new Option(name,id)));return el;};
const button=(text,action)=>Object.assign(node("button",text),{type:"button",onclick:action});
const details=text=>{const el=node("details");el.append(node("summary",text));return el;};
const lang=new URLSearchParams(location.search).get("lang")||localStorage.getItem("finansas.localLang")||"es";
const t=(es,en)=>lang==="en"?en:es;
document.documentElement.lang=t("es","en");
// An older installed package may not have cached field help yet. Keep the register usable.
void import("./field-help.js").then(({fieldHelp})=>fieldHelp(()=>document.documentElement.lang)).catch(()=>{});
function hints(fields){
  for(const [key,control] of Object.entries(fields))control.dataset.helpKey=key;
}
localStorage.setItem("finansas.localLang",t("es","en"));
$("title").textContent=t("Caja sin conexión","Offline register");
$("home").textContent=t("Inicio","Home");
$("lock").textContent=t("Bloquear","Lock");
const gate=$("gate"),desk=$("desk"),day=86400000;
let state,identity,bytes=0,working=false,refresh=()=>{},timer;
const pending=v=>v.entries.filter(e=>!e.receipt);
let noticeTimer;
const status=(text,alert=false,notice="")=>{
  clearTimeout(noticeTimer);
  $("status").dataset.notice=notice;
  if(notice)noticeTimer=setTimeout(()=>{$("status").dataset.notice="";},4500);
  $("status").textContent=text;
  $("status").dataset.alert=alert;
};
function network(){
  $("network").dataset.off=!navigator.onLine;
  $("network").textContent=navigator.onLine?t("Red disponible","Network available"):t("Sin red · Los registros quedan en este equipo","Offline · Entries stay on this device");
}
network();
watchRelease(()=>lang);
function lock(){
  state=null;
  desk.replaceChildren();
  location.replace("/offline?lang="+t("es","en"));
}
$("lock").onclick=lock;
function watch(){
  clearTimeout(timer);
  if(state)timer=setTimeout(lock,Math.min(5*60000,Math.max(1,state.value.until-Date.now())));
}
for(const event of ["pointerdown","keydown"])document.addEventListener(event,watch);
window.addEventListener("storage",e=>{if(e.key==="finansas.lock"&&state)lock();});
window.addEventListener("pagehide",()=>{desk.hidden=true;state=null;});
window.addEventListener("pageshow",event=>{if(event.persisted)lock();});
async function store(value){
  if(!state)throw Error("LOCKED");
  const active=state;
  bytes=await commit(active,value);
  if(state!==active)return;
  localStorage.setItem("finansas.pending."+active.id,pending(value).length?"1":"0");
  localStorage.setItem("finansas.pending",pending(value).length?"1":"0");
  watch();
}
function problem(error){
  if(error.message==="AUTH")return t("Entra desde Inicio con tu usuario en un dispositivo de confianza y vuelve a la caja local.","Sign in from Home on a trusted device, then reopen the local register.");
  if(error.message==="STALE_TAB")return t("Otra ventana actualizó la caja. Bloquea y vuelve a abrir.","Another tab updated the register. Lock and reopen.");
  return t("No se pudo confirmar. Comprueba la clave, el espacio disponible y la conexión. Conserva tus registros.","Unable to confirm. Check your key, storage and connection. Keep your records.");
}
async function setup(){
  let denied=false;
  try{identity=await who();}catch(e){denied=e.message==="AUTH";}
  if(denied){localStorage.setItem("finansas.lock",crypto.randomUUID());status(problem(Error("AUTH")),true);return;}
  const username=input("text",{value:identity?.username||"",readOnly:!!identity,autocomplete:"off",maxLength:48});
  const pass=input("password",{minLength:10,maxLength:128,autocomplete:"off"});
  const confirmKey=input("password",{autocomplete:"off",maxLength:128});
  const duration=select([[1,t("1 día","1 day")],[3,t("3 días","3 days")],[7,t("7 días","7 days")]]);
  duration.value="3";
  hints({username,localKey:pass,repeatKey:confirmKey,duration});
  const form=node("form"),open=node("button",t("Desbloquear","Unlock"));
  const native=button(t("Huella, rostro o PIN del dispositivo","Fingerprint, face or device PIN"),()=>enter(true));
  const id=identity?await profile(username.value):null;
  const initial=id?await read(id):null;
  const create=identity&&!initial;
  form.append(field(t("Usuario","Username"),username));
  if(initial?.native)form.append(native);
  else if(!identity){
    native.hidden=true;
    form.append(native);
    username.oninput=async()=>{
      const login=username.value;
      try{
        const record=await read(await profile(login));
        if(login===username.value)native.hidden=!record?.native;
      }catch{native.hidden=true;}
    };
  }
  form.append(field(t("Clave local · mínimo 10 caracteres","Local key · at least 10 characters"),pass));
  if(create){
    form.append(field(t("Repite la clave local","Repeat local key"),confirmKey),field(t("Plazo sin red desde la verificación","Offline access after verification"),duration));
    open.textContent=t("Preparar este dispositivo","Prepare device");
    gate.append(node("p",t("Usa una clave distinta de tu contraseña. Sin ella o el desbloqueo del equipo no podrás recuperar datos pendientes. Borrar los datos del navegador también los elimina.","Use a separate key. Without it or device unlock you cannot recover pending data. Clearing browser storage also removes it.")));
  }else gate.append(node("p",t("Abre tu copia cifrada. Si no la preparaste, vuelve con conexión.","Open your encrypted copy. First setup requires a connection.")));
  form.append(open);
  gate.append(form);
  form.onsubmit=e=>{e.preventDefault();void enter(false);};
  async function enter(useDevice){
    if(working||!username.reportValidity())return;
    working=open.disabled=native.disabled=true;
    try{
      const keyId=id||await profile(username.value),record=await read(keyId);
      status(t("Comprobando…","Checking…"));
      let next;
      if(create){
        if(record||pass.value!==confirmKey.value)throw Error("KEY");
        const key=await derive(pass.value);
        const books=await catalog(identity);
        if(!books.length){status(t("Primero crea una caja y un rubro o solicita acceso.","Create a register and category first or request access."),true);return;}
        await prepare();
        next={id:keyId,key,rev:0,value:{binding:identity.binding,days:Number(duration.value),books,entries:[],last:null}};
      }else{
        if(!record||useDevice&&!record.native)throw Error("KEY");
        next=useDevice?await unlockDevice(keyId,record):await unlock(keyId,record,pass.value);
        bytes=record.data.byteLength;
      }
      const v=next.value;
      if(identity&&navigator.onLine){
        const user=await who();
        if(user.binding!==v.binding)throw Error("AUTH");
        if(!create){
          v.books=await catalog(user);
          // Keep access to previously saved receipts if the public update fails.
          await prepare().catch(()=>{});
        }
        v.until=Math.min(user.until,user.now+v.days*day);
        v.checked=user.now;
        v.epoch=epoch();
        bytes=await commit(next,v);
      }else if(create||v.epoch!==epoch()||Date.now()>=v.until||Date.now()<v.checked-300000)throw Error("AUTH");
      state=next;
      gate.hidden=true;
      gate.replaceChildren();
      desk.hidden=$("lock").hidden=false;
      status(t("Dispositivo preparado · Copia cifrada","Device ready · Encrypted copy"));
      render();
      watch();
      if(navigator.onLine)setTimeout(sync,0);
    }catch(e){
      if(e.message==="AUTH")localStorage.setItem("finansas.lock",crypto.randomUUID());
      status(useDevice&&e.message!=="AUTH"?t("No se completó el desbloqueo. Intenta con la clave local.","Device unlock failed. Try the local key."):problem(e),true);
    }
    finally{pass.value=confirmKey.value="";working=open.disabled=native.disabled=false;}
  }
}

function allowed(books,e){
  const b=books.find(b=>bookKey(b)===e.book&&b.currency===e.body.currency);
  return b&&b.items.some(i=>i.id===e.body.cashAccountId&&i.kind==="cash")&&
    b.items.some(i=>i.id===e.body.categoryAccountId&&i.kind===e.body.kind);
}
async function sync(){
  if(!state||working||!navigator.onLine)return;
  if(Date.now()>=state.value.until||epoch()!==state.value.epoch)return lock();
  const current=state;
  working=true;
  refresh();
  try{
    const user=await who();
    if(current!==state)return;
    if(user.binding!==current.value.binding)throw Error("AUTH");
    if(!identity){
      const books=await catalog(user);
      if(current!==state)return;
      if(!sameScope(books,current.value.books)){
        localStorage.setItem("finansas.lock",crypto.randomUUID());
        return lock();
      }
      await store({...current.value,books});
      if(current!==state)return;
      identity=user;
    }
    const consumed=new Set();
    let confirmed=0;
    for(const item of pending(current.value)){
      if(state!==current)return;
      const book=allowed(current.value.books,item)&&current.value.books.find(b=>bookKey(b)===item.book);
      if(!book||item.conflict)continue;
      const {path,body}=offlinePost(book,item);
      const response=await request(user.binding,path,{method:"POST",
        headers:{"content-type":"application/json","idempotency-key":item.key},body:JSON.stringify(body)});
      if(state!==current)return;
      if([401,403,404].includes(response.status))throw Error("AUTH");
      if(response.status>=500||response.status===429)throw Error("RETRY");
      const result=await response.json();
      const receipt=item.type==="free"?result.id:result.entry?.id;
      const patch=response.status===201&&receipt?
        {receipt,synced:Date.now(),error:null}:{error:response.status,
          conflict:response.status===409&&result.code==="SUPPLY_CONFLICT"&&!!body.supplies?.length};
      if(state!==current)return;
      let books=current.value.books;
      if(patch.receipt&&body.supplies?.length){
        // Commit the acknowledgement and the local deduction together. Re-read each affected
        // project once below in case the previous acknowledgement was lost in transit.
        consumed.add(item.book);
        books=books.map(b=>bookKey(b)!==item.book||!b.supplies?b:{...b,supplies:b.supplies.map(i=>{
          const line=body.supplies.find(l=>l.itemId===i.id);
          return line?{...i,stockMilli:String(Math.max(0,Number(i.stockMilli)-Number(line.quantityMilli)))}:i;
        })});
      }
      await store({...current.value,books,entries:current.value.entries.map(e=>e.key===item.key?{...e,...patch}:e)});
      if(current!==state)return;
      if(patch.receipt){confirmed++;localStorage.setItem("finansas.synced",crypto.randomUUID());}
      refresh();
    }
    if(state!==current)return;
    if(consumed.size){
      const books=[];
      for(const b of current.value.books){
        if(!consumed.has(bookKey(b)))books.push(b);
        else{
          try{books.push({...b,supplies:await serviceSnapshot(user,b)});}
          catch(e){if(e.message==="AUTH")throw e;books.push(b);}
        }
      }
      if(current!==state)return;
      await store({...current.value,books});
      if(current!==state)return;
    }
    const count=pending(current.value).length;
    if(!count)await store({...current.value,last:Date.now()});
    if(state!==current)return;
    status(pending(current.value).some(e=>e.conflict)?t("Hay insumos por revisar. Elige Revisar insumos en los pendientes. Conserva el registro original.",
      "Supplies need attention. Select Review supplies under pending entries. Keep the original entry."):count?t("Hay pendientes. Revisa los permisos y rubros antes del cierre.","Pending entries. Check permissions and categories before closing."):
      t("Sincronización completa. Consulta el diario para el cierre definitivo.","Sync complete. Check the journal for the final close."),!!count,confirmed&&!count?"saved":"");
  }catch(e){
    if(current!==state)return;
    if(e.message==="AUTH"){
      localStorage.setItem("finansas.lock",crypto.randomUUID());
      lock();
    }else status(e.message==="STALE_TAB"?problem(e):t("Envío interrumpido. Los pendientes siguen guardados. Reintenta cuando haya red.","Sync interrupted. Pending entries are saved. Retry when online."),true);
  }finally{working=false;if(current===state){refresh();void pull();}}
}
// Only a definitive server rollback allows the version to be refreshed. Lost responses
// retry the exact same body and key. The operator must confirm the same items and quantities.
async function reviewSupplies(entry,book){
  if(working||!state||!entry.conflict||entry.receipt)return;
  if(Date.now()>=state.value.until||epoch()!==state.value.epoch)return lock();
  if(!navigator.onLine){status(t("Conéctate para verificar existencias.","Go online to check stock."),true);return;}
  const active=state;
  working=true;refresh();
  try{
    const user=await who();
    if(active!==state)return;
    if(user.binding!==active.value.binding)throw Error("AUTH");
    const items=await serviceSnapshot(user,book,entry.body.effectiveDate);
    if(active!==state)return;
    const lines=[],details=[];
    for(const line of entry.body.supplies){
      const item=items?.find(i=>i.id===line.itemId);
      if(!item||Number(item.stockMilli)<Number(line.quantityMilli)){
        status(t("Falta stock o el modelo está deshabilitado para esa fecha. Pide al titular que revise el inventario y vuelve a intentarlo. Se conserva el pendiente.",
          "Insufficient stock or disabled item on that date. Ask a manager to review inventory and retry. Entry kept."),true);
        return;
      }
      lines.push({...line,version:item.version});
      details.push(item.name+" · "+item.sku+" × "+Number(line.quantityMilli)/1000+" "+item.unit);
    }
    if(!confirm([entry.category,entry.body.effectiveDate,...details,
      t("¿Confirmas que usaste estos materiales? Se validará la versión vigente para esa fecha y se reenviará el mismo registro.",
        "Confirm materials used? The applicable version for that date will be verified before retrying the same entry.")].join("\n")))return;
    await store({...active.value,entries:active.value.entries.map(e=>e.key!==entry.key?e:
      {...e,body:{...e.body,supplies:lines},conflict:false,error:null})});
    if(active===state)setTimeout(sync,0);
  }catch(e){
    if(active===state){if(e.message==="AUTH")return lock();status(problem(e),true);}
  }finally{working=false;if(active===state)refresh();}
}
window.addEventListener("online",()=>{network();identity=null;void sync();});
setInterval(()=>{
  if(state&&!working&&!document.hidden&&navigator.onLine&&pending(state.value).some(e=>!e.error&&allowed(state.value.books,e)))void sync();
},60000);
let pull=()=>{};
window.addEventListener("offline",()=>{network();void pull();});
adaptivePoll(()=>{if(!working)void pull();},()=>true);
window.addEventListener("visibilitychange",()=>{
  if(!document.hidden&&state){
    if(Date.now()>=state.value.until||epoch()!==state.value.epoch)return lock();
    if(navigator.onLine)void sync();
  }
});
function today(book){
  const parts=new Intl.DateTimeFormat("en",{timeZone:book.timeZone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts();
  return ["year","month","day"].map(k=>parts.find(p=>p.type===k).value).join("-");
}
function minor(raw,currency){
  const digits=currencyDigits(currency);
  const value=raw.trim().replace(",",".");
  if(!/^\d{1,13}(\.\d+)?$/.test(value))throw Error("AMOUNT");
  const [a,b=""]=value.split(".");
  if(b.length>digits)throw Error("AMOUNT");
  const amount=BigInt(a+b.padEnd(digits,"0"));
  if(amount>1000000000000n)throw Error("AMOUNT");
  return amount;
}
const reasons=[["",t("Elige un motivo","Choose a reason")],["control",t("Control incluido","Included follow-up")],
  ["staff",t("Personal del equipo","Staff")],["family",t("Familiar","Family member")],
  ["courtesy",t("Cortesía","Courtesy")],["authorized",t("Autorización profesional","Authorized waiver")]];
const methods=[["cash",t("Efectivo","Cash")],["transfer",t("Transferencia","Transfer")],
  ["deposit",t("Depósito","Deposit")],["credit_card",t("Tarjeta de crédito","Credit card")],
  ["debit_card",t("Tarjeta de débito","Debit card")],["other",t("Otro","Other")]];
const moneyInput=()=>input("text",{inputMode:"decimal",placeholder:"0",maxLength:18});
const methodName=id=>methods.find(m=>m[0]===id)[1];
function render(){
  const v=state.value;
  const info=node("section"),summary=node("strong"),storage=node("p"),retry=button(t("Sincronizar","Sync"),sync);
  const settings=details(t("Configuración del dispositivo","Device settings"));
  const device=button("",async()=>{
    if(working)return;
    working=true;
    const current=state;
    try{
      const native=current.key.native?undefined:await registerDevice(current);
      if(current!==state)return;
      const copy={...current,key:{...current.key,native}};
      bytes=await commit(copy,current.value);
      if(current!==state)return;
      state=copy;
      status(t("Preferencia guardada.","Preference saved."));
    }catch{status(t("Este equipo no completó el desbloqueo seguro. Usa la clave local.","This device did not complete secure unlock. Use your local key."),true);}
    finally{working=false;if(state)refresh();}
  });
  const erase=button(t("Eliminar copia local","Remove local copy"),async()=>{
    if(working||pending(state.value).length||!confirm(t("¿Borrar este historial local? El diario se conserva en el servidor.","Erase local history? The server journal is preserved.")))return;
    working=true;
    try{await remove(state);localStorage.removeItem("finansas.pending."+state.id);localStorage.removeItem("finansas.pending");lock();}
    catch(e){working=false;status(problem(e),true);}
  });
  erase.className="secondary";
  settings.append(storage,node("p",t("El teléfono elige huella, rostro, PIN o patrón según lo que admita. Conserva tu clave local. El bloqueo automático se activa tras cinco minutos de inactividad.",
    "Your device chooses fingerprint, face, PIN or pattern where supported. Keep your local key. Locks after five minutes of inactivity.")),group(device,erase));
  info.append(summary,node("p",t("Los comprobantes locales no sustituyen al cierre final.","Local receipts do not replace final closure.")),retry);
  desk.append(info,settings);
  if(!state.key.native && window.PublicKeyCredential){
    const setupDevice=button(t("Configurar huella, rostro o bloqueo de pantalla","Set up fingerprint, face or screen lock"),()=>{
      settings.open=true;
      device.focus();
    });
    setupDevice.className="secondary";
    info.append(setupDevice);
  }
  const guide=details(t("Mi guía · Trabajar sin internet","My guide · Working offline"));
  guide.firstChild.prepend(portrait(Number(localStorage.getItem("finansas.guide.avatar"))||0));
  guide.append(node("p",t("Elige espacio, caja y fecha. Guarda cada actividad una sola vez. Si hay pago mixto, escribe el total y la parte del segundo método. Al volver la red deja esta pantalla abierta y desbloqueada.",
    "Choose workspace, register and date. Save each activity once. For split payments enter the total and second share. Keep this page open and unlocked when back online.")),
    node("p",t("Conserva los apuntes originales hasta confirmar el envío. Los datos del navegador pueden borrarse. Si reinicias la aplicación, vuelve a abrir la caja local para sincronizar.",
      "Keep original records until confirmed. Browser storage may be cleared. After restarting, open the local register again to sync.")));
  guide.append(node("p",t("Si recibiste dinero, elige Ingreso y marca Contar como atención. Para un control gratuito elige Sin cobro y el motivo. Los códigos RP- se usan con internet.",
    "For payments choose Income and check Count as visit. For a free follow-up choose No charge and the reason. Redeem RP- codes online.")),
    node("p",t("Abre Insumos usados, busca el modelo y escribe la cantidad. Los pendientes reservan unidades solo en este equipo. Al volver la red comprueba que queden cero pendientes. Si hay una diferencia, pulsa Revisar insumos antes del cierre.",
      "Open Supplies used, find the model and enter quantity. Pending units are reserved on this device only. Reconnect and check for zero pending entries. Use Review supplies before closing if needed.")));
  desk.append(guide);
  const form=node("form"),editor=node("section"),history=node("section");
  const book=select(v.books.map(b=>[bookKey(b),[b.familyName,b.name,b.currency].filter(Boolean).join(" · ")]));
  const cash=select([]),kind=select([["income",t("Ingreso","Income")],["expense",t("Egreso","Expense")],["free",t("Sin cobro","No charge")]]),category=select([]);
  const date=input("date"),amount=moneyInput(),first=select(methods),second=select([["",t("Sin segundo pago","Single payment")],...methods]);
  const part=moneyInput(),portion=field(t("Segundo importe","Second amount"),part);
  const attendance=input("checkbox",{required:false}),check=node("label");
  check.append(attendance,t("Contar como atención","Count as visit"));
  const note=Object.assign(node("textarea"),{maxLength:380,rows:2});
  const send=node("button",t("Guardar movimiento","Save entry"));
  hints({books:book,account:cash,localKind:kind,category,localDate:date,money:amount,method:first,localSplit:second,secondAmount:part,attendanceRecord:attendance,note});
  const reason=select(reasons),reference=input("text",{maxLength:48,required:false}),authorized=input("text",{maxLength:100,required:false});
  hints({localReason:reason,visitRef:reference,authorizedBy:authorized});
  const freeGroup=group(field(t("Motivo del importe cero","Reason for zero charge"),reason),
    field(t("Comprobante (opcional)","Voucher (optional)"),reference),field(t("Autorizó (opcional)","Authorized by (optional)"),authorized));
  const freeHint=node("p",t("Cuenta una atención sin recibir dinero. Para usar códigos RP- vuelve con internet.",
    "Counts one visit with no payment. Go online to redeem RP- codes."));
  const charges=group(field(t("Importe total","Total amount"),amount),field(t("Pago","Payment"),first));
  const splits=group(field(t("Pago mixto","Split payment"),second),portion);
  const selected=()=>state?.value.books.find(b=>bookKey(b)===book.value);
  const categories=()=>{
    const free=kind.value==="free";
    category.replaceChildren(...selected().items.filter(i=>i.kind===(free?"income":kind.value)).map(i=>new Option(i.name,i.id)));
    check.hidden=kind.value!=="income";
    if(check.hidden)attendance.checked=false;
    freeGroup.hidden=freeHint.hidden=!free;
    reason.disabled=reference.disabled=authorized.disabled=!free;
    charges.hidden=splits.hidden=amount.disabled=first.disabled=second.disabled=part.disabled=free;
    send.textContent=free?t("Guardar atención sin cobro","Save visit without collection"):t("Guardar movimiento","Save entry");
    picker.render(selected());
  };
  const change=()=>{
    const b=selected();
    cash.replaceChildren(...b.items.filter(i=>i.kind==="cash").map(i=>new Option(i.name,i.id)));
    if(cash.options.length>1)cash.prepend(new Option("—","",true,true));
    date.value=date.max=today(b);
    for(const opt of kind.options)opt.disabled=!b.items.some(i=>i.kind===opt.value);
    const free=kind.querySelector('[value="free"]');
    free.hidden=free.disabled=b.kind!=="project"||!b.items.some(i=>i.kind==="income");
    kind.value=b.items.some(i=>i.kind==="income")?"income":"expense";
    categories();
  };
  second.onchange=()=>{portion.hidden=!second.value;part.required=!!second.value;};
  second.onchange();
  form.append(group(field(t("Espacio","Workspace"),book),field(t("Caja o profesional","Register or professional"),cash)),
    group(field(t("Fecha efectiva","Effective date"),date),field(t("Tipo","Type"),kind),field(t("Rubro","Category"),category)),
    check,charges,splits,freeHint,freeGroup,
    field(t("Nota · sin datos personales de pacientes","Note · no patient details"),note),send);
  const picker=createVisitSupplies?.(form,()=>document.documentElement.lang,null,{
    id:"local-supplies",fields:{cash,category,date,note,kind,attendanceRecord:attendance},
    local:params=>localSupplies(selected(),state.value.entries,params)
  })??{render(){},refresh(){},reset(){},append(){return true;}};
  const catalogHint=node("p",t("Abre la caja local con internet para actualizar los insumos de este equipo antes de registrar su uso.",
    "Open the register online to refresh this device’s materials before recording their use."));
  editor.append(catalogHint);
  attendance.onchange=()=>picker.render(selected());
  editor.append(node("h2",t("Registrar actividad","Record activity")),form);
  const cloud=details(t("Mis últimos 10 registros en línea · todos mis equipos","My last 10 online entries · all my devices"));
  const list=node("ul");
  cloud.append(list);
  desk.append(editor,cloud,history);
  let sequence=0;
  pull=async()=>{
    const token=++sequence,b=selected(),current=state;
    if(!current||!cloud.open||!b||!cash.value||!date.value){
      list.replaceChildren();
      return;
    }
    const params=new URLSearchParams({from:date.value,to:date.value,cash:cash.value,visits:"1"});
    try{
      if(!navigator.onLine)throw Error();
      const response=await request(current.value.binding,route(b,"sync")+"&"+params);
      if(token!==sequence||current!==state)return;
      if([401,403,404].includes(response.status))return lock();
      if(!response.ok)throw Error();
      window.dispatchEvent(new CustomEvent("finansas-pressure",{detail:Number(response.headers.get("x-finansas-pressure"))}));
      const {receipts}=await response.json();
      if(token!==sequence||current!==state)return;
      list.replaceChildren(...receipts.map(row=>node("li",[
        new Date(row.at).toLocaleTimeString(lang,{timeZone:b.timeZone}),
        b.items.find(i=>i.id===row.category)?.name,
        row.kind==="free"?t("Sin cobro","No charge"):(row.kind==="expense"?"−":"+")+decimalAmount(row.amount,b.currency)+" "+b.currency,
        row.reversed?t("Anulado","Reversed"):""
      ].filter(Boolean).join(" · "))));
      if(!receipts.length)list.append(node("li",t("Sin registros confirmados para esta caja y día.","No confirmed entries for this register and day.")));
    }catch{
      if(token===sequence&&current===state)list.replaceChildren(node("li",t("Conéctate para actualizar esta lista.","Connect to refresh this list.")));
    }
  };
  cloud.ontoggle=pull;
  const draw=()=>{
    if(!state)return;
    const value=state.value,count=pending(value).length;
    const shortcut=info.querySelector(".secondary");
    if(shortcut)shortcut.hidden=!!state.key.native;
    summary.textContent=t("Pendientes de envío · ","Pending sync · ")+count+"  ·  "+t("Confirmados · ","Confirmed · ")+(value.entries.length-count);
    storage.textContent=Math.ceil(bytes/1024)+" KiB · "+t("Acceso local hasta ","Offline until ")+new Date(value.until).toLocaleString(lang)+
      " · "+t("Última sincronización ","Last sync ")+(value.last?new Date(value.last).toLocaleString(lang):"—");
    device.textContent=state.key.native?t("Quitar desbloqueo del dispositivo","Remove device unlock"):t("Activar desbloqueo del dispositivo","Enable device unlock");
    erase.disabled=working||!!count;
    send.disabled=retry.disabled=device.disabled=working;
    editor.hidden=!value.books.length;
    cloud.hidden=!selected()||!cash.value||!date.value;
    info.querySelectorAll("[data-conflict]").forEach(el=>el.remove());
    history.replaceChildren();
    catalogHint.hidden=!!createVisitSupplies&&selected()?.supplies!==null&&!!selected()?.kind;
    picker.render(selected());
    if(!working)picker.refresh();
    for(const e of pending(value).filter(e=>e.conflict&&allowed(value.books,e))){
      const b=value.books.find(b=>bookKey(b)===e.book);
      const review=button(t("Revisar insumos","Review supplies"),()=>reviewSupplies(e,b));
      review.disabled=working;
      const alert=node("article");
      alert.append(node("strong",[b.name,b.items.find(i=>i.id===e.body.cashAccountId).name,e.body.effectiveDate,e.category].join(" · ")),
        node("p",e.summary),node("p",t("Sin confirmar. Comprueba el stock y el modelo antes de reenviar.",
          "Unconfirmed. Check stock and model before retrying.")),review);
      info.append(alert);
      alert.dataset.conflict="";
    }
    const missing=pending(value).filter(e=>!allowed(value.books,e)).length;
    if(missing)history.append(node("p",missing+t(" pendientes sin acceso actual. Solicita revisar los permisos. No vuelvas a registrarlos."," pending without current access. Request a permission review. Do not enter them again.")));
    if(selected()&&cash.value&&date.value)report(history,value,selected(),cash.value,date.value);
    else history.append(node("p",t("Selecciona una caja y fecha para consultar su historial local.","Choose a register and date to see local history.")));
  };
  refresh=draw;
  kind.onchange=()=>{picker.reset();categories();};
  reference.oninput=()=>reference.setCustomValidity("");
  book.onchange=()=>{
    amount.value=note.value=part.value=second.value=reason.value=reference.value=authorized.value="";
    reference.setCustomValidity("");
    attendance.checked=false;
    second.onchange();
    change();draw();list.replaceChildren();void pull();
  };
  cash.onchange=date.onchange=()=>{draw();list.replaceChildren();void pull();};
  if(v.books.length)change();
  draw();
  form.onsubmit=async event=>{
    event.preventDefault();
    if(working||!state)return;
    if(Date.now()>=state.value.until||epoch()!==state.value.epoch)return lock();
    const free=kind.value==="free";
    if(free&&/^RP-/i.test(reference.value.trim())){
      reference.setCustomValidity(t("Usa este código con internet para verificar que sigue disponible.","Redeem this code online to check availability."));
      reference.reportValidity();return;
    }
    const visit={attendanceRecord:free||attendance.checked};
    if(!picker.append(visit))return;
    working=true;
    send.disabled=true;
    try{
      const b=selected(),total=free?0n:minor(amount.value,b.currency),split=!free&&second.value?minor(part.value,b.currency):0n;
      if((!free&&(!total||split>=total||second.value&&(!split||first.value===second.value)))||date.value>today(b))throw Error("AMOUNT");
      const payments=free?[]:[{accountId:cash.value,method:first.value,amountMinor:String(total-split)}];
      if(split)payments.push({accountId:cash.value,method:second.value,amountMinor:String(split)});
      const at=Date.now(),stamp=new Date(at).toISOString();
      const entry={key:crypto.randomUUID(),book:bookKey(b),at,category:category.selectedOptions[0].text,
        ...(free?{type:"free"}:{}),
        body:{kind:free?"income":kind.value,...(free?{reason:reason.value,reference:reference.value.trim(),authorizedBy:authorized.value.trim()}:{}),currency:b.currency,effectiveDate:date.value,amountMinor:String(total),payments,
          ...visit,cashAccountId:cash.value,categoryAccountId:category.value,
          note:[note.value.trim(),t("Registro local · ","Local entry · ")+stamp].filter(Boolean).join(" · "),
          lateReason:t("Registro local pendiente de sincronización · ","Offline entry awaiting sync · ")+stamp}};
      if(entry.body.supplies)entry.summary=entry.body.supplies.map(line=>{
        const model=b.supplies.find(i=>i.id===line.itemId);
        return model.name+" · "+model.sku+" × "+Number(line.quantityMilli)/1000+" "+model.unit;
      }).join(" · ");
      await store({...state.value,entries:[...state.value.entries,entry]});
      picker.reset();
      reason.value=reference.value=authorized.value="";
      amount.value=part.value=note.value=second.value="";
      second.onchange();
      status(t("Guardado en este equipo. Pendiente de confirmación.","Saved on this device. Awaiting confirmation."),false,"pending");
      if(navigator.onLine)setTimeout(sync,0);
    }catch(e){status(e.message==="AMOUNT"?t("Revisa el importe y los métodos. El segundo debe ser distinto.","Check the amount and select distinct payment methods."):problem(e),true);}
    finally{working=false;draw();$("status").scrollIntoView({block:"nearest"});}
  };
}

function report(panel,value,b,cash,date){
  const entries=value.entries.filter(e=>e.book===bookKey(b)&&e.body.cashAccountId===cash&&e.body.effectiveDate===date&&allowed(value.books,e));
  const title=t("Cuadre provisional","Provisional register report");
  const warning=t("Solo incluye registros de esta caja local. No incluye saldos anteriores ni otros equipos.","Only this local register. Excludes opening balances and other devices.");
  const name=b.items.find(i=>i.id===cash).name;
  const money=n=>decimalAmount(String(n),b.currency);
  const totals=new Map();
  let net=0n,income=0n,expenses=0n,visits=0;
  const rows=[[date,b.name,name,b.currency],[warning],
    [t("Rubro","Category"),t("Importe","Amount"),t("Métodos","Methods"),t("Estado","Status"),t("Hora local","Local time")]];
  const list=details(t("Historial del día","Daily history"));
  for(const e of entries){
    const body=e.body,sign=body.kind==="income"?1n:-1n;
    const signed=sign*BigInt(body.amountMinor);
    if(sign===1n)income+=signed;else expenses-=signed;
    net+=signed;
    if(body.attendanceRecord)visits++;
    const breakdown=e.type==="free"?t("Sin cobro","No charge")+" · "+reasons.find(([id])=>id===body.reason)[1]:body.payments.map(p=>{
      totals.set(p.method,(totals.get(p.method)||0n)+sign*BigInt(p.amountMinor));
      return methodName(p.method)+" "+money(p.amountMinor);
    }).join(" + ");
    const label=e.receipt?t("Confirmado","Confirmed"):e.error?t("Revisar","Review")+" "+e.error:t("Pendiente","Pending");
    const time=new Date(e.at).toLocaleTimeString(lang);
    rows.push([e.category,{decimal:money(signed)},breakdown,label,time]);
    const line=node("article");
    line.append(node("strong",time+" · "+e.category+" · "+money(signed)),node("p",breakdown+" · "+label),node("p",body.note));
    if(e.summary)line.append(node("p",e.summary));
    list.append(line);
  }
  panel.append(node("h2",title),node("p",warning));
  for(const row of [[t("Atenciones","Visits"),String(visits)],[t("Ingresos","Income"),money(income)],
    [t("Egresos","Expenses"),money(expenses)],[t("Neto","Net"),money(net)],...Array.from(totals,([key,num])=>[methodName(key),money(num)])]){
    rows.push(row);
    panel.append(node("p",row.join(" · ")));
  }
  if(entries.length){
    const opening=moneyInput(),counted=moneyInput(),diff=node("p");
    hints({opening,counted});
    const openingLabel=t("Efectivo al iniciar el registro local","Opening cash at start of local entry");
    const countedLabel=t("Efectivo contado","Cash counted");
    const receipt=()=>{
      if(!opening.value&&!counted.value)return [];
      const start=minor(opening.value,b.currency),end=minor(counted.value,b.currency);
      const expected=start+(totals.get("cash")||0n);
      return [[openingLabel,money(start)],[t("Efectivo esperado","Expected cash"),money(expected)],
        [countedLabel,money(end)],[t("Diferencia","Difference"),money(end-expected)]];
    };
    const update=()=>{
      try{diff.textContent=receipt().filter((_,i)=>i%2).map(row=>row.join(" · ")).join(" / ");}
      catch{diff.textContent=t("Completa ambos importes para cuadrar.","Enter both amounts to reconcile.");}
    };
    opening.oninput=counted.oninput=update;
    panel.append(group(field(openingLabel,opening),field(countedLabel,counted)),diff,
      node("p",t("Este conteo solo se incluye en la descarga. Registra el cierre definitivo en línea.","This count is for download only. Record final closure online.")));
    panel.append(list,group(...["PDF","Excel"].map(format=>button(format,()=>{
      let reportRows;
      try{reportRows=rows.concat(receipt());}catch{update();return;}
      const pdf=format==="PDF";
      const exportRows=reportRows.map(row=>row.length===2?[row[0],{decimal:row[1]}]:row);
      const file=pdf?buildTablePdf(title,exportRows.map((cells,i)=>i===2?{cells,kind:"heading"}:
        i===entries.length+6?{cells,kind:"total"}:cells),{repeat:rows.slice(0,1)}):
        buildTableXlsx([[title],...exportRows],{columns:5,widths:[30,24,36,20,18],headers:[4],totals:[entries.length+8]});
      save(file,"finansas-local-"+date+(pdf?".pdf":".xlsx"));
    }))));
  }
  if(b.role!=="cashier"&&b.kind==="project"){
    const calc=details(t("Estimar honorarios","Estimate fees"));
    const gross=moneyInput(),cost=moneyInput(),rate=input("number",{min:"0",max:"100",step:"0.01"});
    gross.value=money(income);cost.value="0";
    const output=node("p");
    calc.append(node("p",t("Simulación manual. Los acuerdos mensuales se aplican en línea.","Manual estimate. Monthly agreements are applied online.")),
      group(field(t("Cobrado","Collected"),gross),field(t("Costos","Costs"),cost),field("%",rate)),output);
    hints({gross,cost,rate});
    calc.oninput=()=>{
      try{
        const base=minor(gross.value,b.currency)-minor(cost.value,b.currency);
        if(!rate.value||!rate.validity.valid)throw Error();
        output.textContent=b.currency+" "+money(base>0n?(base*BigInt(Math.round(rate.valueAsNumber*100))+5000n)/10000n:0n);
      }catch{output.textContent="—";}
    };
    panel.append(calc);
  }
}
setup().catch(e=>status(problem(e),true));
