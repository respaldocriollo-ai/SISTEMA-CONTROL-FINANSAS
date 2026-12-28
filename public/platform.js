import {invitationExpiryNotice,invitationFormat} from "./invitation-expiry.js";
import {apiFetch} from "./diagnostic-log.js";
const words={
  es:{title:"Administración de plataforma",guide:"Esta invitación crea un hogar independiente. Para añadir una persona a tu familia o proyecto usa Invitar. El enlace dura ocho días naturales y solo se muestra al generarlo.",
    code:"Código nuevo del autenticador",create:"Generar enlace",copy:"Copiar enlace",copied:"Enlace copiado.",manual:"Selecciona el enlace y cópialo.",revoke:"Revocar",refresh:"Actualizar lista",
    current:"Invitaciones activas",created:"Creada",expires:"Vence",none:"No hay enlaces activos.",busy:"Verificando…",revoked:"Invitación revocada.",
    error:"No se pudo verificar la acción. Consulta la lista antes de repetirla.",INVALID_TOTP:"Usa un código nuevo del autenticador.",RATE_LIMIT:"Demasiados intentos. Espera antes de repetir.",INVITATION_CAPACITY:"Se alcanzó el límite de invitaciones activas.",
    stale:"Este enlace ya se utilizó, venció o se canceló. Actualiza la lista para revisar los demás.",
    question:"¿Revocar este enlace de invitación?",share:"Enlace privado para la nueva familia",missing:"Usa el código del autenticador para continuar."},
  en:{title:"Platform administration",guide:"This invitation creates an independent household. To add someone to your family or project use Invite. The link lasts eight calendar days and appears only when issued.",
    code:"Fresh authenticator code",create:"Generate link",copy:"Copy link",copied:"Link copied.",manual:"Select and copy the link.",revoke:"Revoke",refresh:"Refresh list",
    current:"Active invitations",created:"Created",expires:"Expires",none:"No active links.",busy:"Verifying…",revoked:"Invitation revoked.",
    error:"Could not verify the action. Check the list before repeating it.",INVALID_TOTP:"Use a new authenticator code.",RATE_LIMIT:"Too many attempts. Try again later.",INVITATION_CAPACITY:"Active invitation limit reached.",
    stale:"This link has already been used, expired or cancelled. Refresh to check the others.",
    question:"Revoke this invitation link?",share:"Private link for the new family",missing:"Enter your authenticator code to continue."}
};
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
// Never render free-form upstream error text, even from an unexpected response.
const diagnostics=new Map(Object.entries({
  CONFIG_JSON:["Revisa la estructura JSON del secreto.","Check the secret’s JSON structure."],
  ACCOUNT_FORMAT:["El campo account debe tener 32 caracteres hexadecimales en minúsculas.","The account field requires 32 lowercase hexadecimal characters."],
  TOKEN_FORMAT:["Revisa el campo token. Debe contener solo la clave, sin espacios ni prefijo Bearer.","Check the token field. Use only the key without spaces or a Bearer prefix."],
  DAY_START:["La medición comienza después de las 00:15 UTC.","Measurements start after 00:15 UTC."],
  AUTHENTICATION:["Cloudflare rechazó la autenticación. Revisa la vigencia de la credencial.","Cloudflare rejected authentication. Check credential validity."],
  ACCESS_DENIED:["Acceso denegado. Revisa permisos, cuenta autorizada y restricciones de IP.","Access denied. Check permissions, account scope and IP restrictions."],
  RATE_LIMIT:["Cloudflare limitó las consultas. Espera antes de reintentar.","Cloudflare rate-limited the request. Wait before retrying."],
  UPSTREAM:["El servicio de Cloudflare devolvió un error de servidor.","Cloudflare returned a server error."],
  HTTP_ERROR:["Cloudflare rechazó la solicitud HTTP.","Cloudflare rejected the HTTP request."],
  NETWORK:["Se interrumpió la conexión del servidor con Analytics.","The server connection to Analytics failed."],
  TIMEOUT:["Analytics superó el plazo de 4,5 segundos.","Analytics exceeded the 4.5-second timeout."],
  RESPONSE_FORMAT:["Analytics devolvió una respuesta con formato inesperado.","Analytics returned an unexpected response format."],
  GRAPHQL:["GraphQL informó un error. Revisa el acceso a los conjuntos de datos y la consulta.","GraphQL reported an error. Check dataset access and the query."],
  ACCOUNT_SCOPE:["Revisa que la cuenta seleccionada esté incluida en el permiso de Analytics.","Check whether Analytics permissions cover the selected account."],
  NO_WORKERS_DATA:["Faltan datos de Workers para el período.","Workers data is missing for the period."],
  NO_DURABLE_DATA:["Faltan datos de Durable Objects para el período.","Durable Objects data is missing for the period."],
  NO_D1_DATA:["Faltan datos de D1 para el período.","D1 data is missing for the period."],
  INVALID_METRIC:["Hay cifras incompletas o inválidas en la medición.","The measurement contains missing or invalid counts."],
  INTERNAL:["Error interno del monitor.","Internal monitor error."]
}));
function showUsageError(meter,diagnostic,es){
  const messages=diagnostics.get(diagnostic?.code);
  if(!messages)throw Error();
  const seconds=diagnostic.retryAfterSeconds;
  const retry=Number.isInteger(seconds)&&seconds>0&&seconds<=901?
    (es?" Vuelve a consultar en ":" Check again in ")+seconds+" s.":"";
  meter.replaceChildren(node("strong",diagnostic.code),node("p",messages[es?0:1]+retry),
    node("p",es?"El ahorro por actividad sigue activo. Para solicitar ayuda, comparte solo el código.":
      "Activity-based savings remain active. Share only the code when requesting help."));
}

export function createPlatform(locale){
  const panel=document.getElementById("platform-panel");
  const summary=panel.querySelector("summary"),guide=node("p"),form=node("form"),label=node("label");
  const code=node("input"),create=node("button"),refresh=node("button"),share=node("label"),link=node("input");
  const copy=node("button"),status=node("p"),heading=node("h4"),list=node("ol");
  const path="/api/v1/platform/invitations";
  let language,current,entries=[],active,w;
  Object.assign(code,{name:"code",required:true,inputMode:"numeric",pattern:"[0-9]{6}",maxLength:6,autocomplete:"one-time-code"});
  Object.assign(link,{name:"invite",readOnly:true,autocomplete:"off"});
  copy.type=refresh.type="button";
  create.type="submit";
  status.setAttribute("role","status");
  form.append(label,create);
  const directory=node("section"),expired=node("section");
  directory.className="platform-directory";
  expired.className="platform-expired";
  let reading;
  function button(text,click,danger=false){
    const el=node("button",text);
    el.type="button";
    el.onclick=click;
    if(danger)el.className="withdraw";
    return el;
  }
  function clearDirectory(){
    reading?.abort();
    reading=null;
    directory.replaceChildren();
    expired.replaceChildren();
  }
  async function loadDirectory(family=null,after=""){
    if(panel.hidden || !panel.open)return;
    clearDirectory();
    const task=reading=new AbortController();
    const es=language==="es";
    const title=node("h3",family?.name??(es?"Familias registradas":"Registered families"));
    const back=button(es?"Todas las familias":"All families",()=>loadDirectory());
    directory.append(title);
    if(family || after)directory.append(back);
    const note=node("p",w.busy);
    note.setAttribute("role","status");
    directory.append(note);
    const params=new URLSearchParams();
    if(family)params.set("family",family.id);
    if(after)params.set("after",after);
    try{
      const response=await apiFetch(path+"/directory?"+params,{cache:"no-store",signal:task.signal,redirect:"error"});
      const data=await response.json();
      if(task!==reading)return;
      if(response.status===401 || data.enabled===false){reset();return;}
      if(!response.ok)throw Error();
      const rows=family?data.members:data.families;
      note.textContent=rows.length?(es?"Solo se muestran identidades y permisos.":"Only identities and access are shown."):(es?"Sin registros.":"No records.");
      const roles=es?{owner:"Titular",administrator:"Administración familiar",reader:"Lectura"}:
        {owner:"Owner",administrator:"Family administrator",reader:"Reader"};
      for(const row of rows){
        const card=node("article"),info=node("div"),name=node("strong",family?row.username:row.name);
        card.append(info);
        info.append(name);
        if(family){
          const details=[roles[row.role],row.projects?(es?"Colaborador · proyectos ":"Collaborator · projects ")+row.projects:"",
            row.disabled?(es?"Deshabilitado":"Disabled"):""].filter(Boolean);
          info.append(node("p",details.join(" · ")));
          if(!row.disabled && row.id!==data.self && !family.archived)card.append(button(es?"Recuperar dispositivo":"Recover device",()=>
            change("recover",family.id,row.id,(es?"Verifica la identidad de ":"Verify the identity of ")+row.username+
              (es?". El enlace reemplaza al anterior y requiere su contraseña actual.":". The link replaces the previous one and requires their current password."),family,row.username)));
          if(row.role!=="owner") card.append(button(es?"Retirar acceso":"Remove access",()=>
            change("remove",family.id,row.id,es?"Retirar todos los accesos de "+row.username+" en "+family.name+" únicamente.":"Remove all access for "+row.username+" in "+family.name+" only.",family),true));
        }else{
          info.append(node("p",row.archived?(es?"Eliminada · historial conservado":"Removed · history retained"):
            (es?"Integrantes ":"Members ")+row.members+(es?" · Colaboradores ":" · Collaborators ")+row.collaborators));
          if(!row.archived)card.append(button(es?"Ver personas":"View people",()=>loadDirectory(row)));
          const question=row.archived?(es?"Restaurar los permisos anteriores de ":"Restore previous access to "):
            (es?"Eliminar del servicio y retirar todos los accesos e invitaciones pendientes sin borrar la contabilidad de ":
              "Remove all access and outstanding invitations while keeping the ledger of ");
          card.append(button(row.archived?(es?"Restaurar":"Restore"):(es?"Eliminar familia":"Remove family"),()=>
            change(row.archived?"restore":"archive",row.id,null,question+row.name+" ("+row.id+")"),!row.archived));
        }
        directory.append(card);
      }
      if(data.more)directory.append(button(es?"Siguientes":"Next",()=>loadDirectory(family,rows.at(-1).id)));
      if(data.expired?.length){
        expired.append(node("h4",es?"Invitaciones vencidas":"Expired invitations"),
          node("p",es?"Retira el enlace vencido y genera uno nuevo arriba si aún hace falta.":"Dismiss the expired link and create a new one above if needed."));
        for(const row of data.expired){
          const line=node("article",invitationFormat(language).format(row.expiresAt)+" · "+row.id.slice(0,8));
          line.append(button(es?"Quitar de la lista":"Dismiss",()=>change("revoke",row.id,null,w.question)));
          expired.append(line);
        }
      }
    }catch{if(task===reading)note.textContent=w.error;}
  }
  async function change(action,id,userId,question,family=null,username=""){
    if(current || !window.confirm(question))return;
    hideLink();
    const pin=window.prompt(w.code);
    if(pin===null)return;
    if(!/^\d{6}$/.test(pin)){status.textContent=w.INVALID_TOTP;status.scrollIntoView();return;}
    const task=current=new AbortController();
    render();
    status.textContent=w.busy;
    try{
      const response=await apiFetch(path+"/"+action,{method:"POST",headers:{"content-type":"application/json"},
        body:JSON.stringify({code:pin,id,...(userId?{userId}:{})}),signal:task.signal,redirect:"error",cache:"no-store"});
      const data=await response.json();
      if(current!==task)return;
      if(!response.ok)throw Error(data.code);
      if(action==="recover"){
        if(!/^\/#device-recovery=[a-f0-9]{64}$/.test(data.path) || !Number.isSafeInteger(data.expiresAt))throw Error();
        share.replaceChildren((language==="es"?"Recuperación privada · ":"Private recovery · ")+username+" · 24 h",link);
        deadline.start(data.expiresAt,true);
        link.value=location.origin+data.path;
        share.hidden=copy.hidden=false;
        status.textContent=language==="es"?"Un solo uso. Envía el enlace únicamente a la persona indicada.":"Single use. Share only with the named user.";
        link.focus();
        link.select();
        return;
      }
      status.textContent=language==="es"?"Cambio guardado.":"Change saved.";
      await loadDirectory(family);
    }catch(e){
      if(current===task)status.textContent=["INVALID_TOTP","RATE_LIMIT"].includes(e.message)?w[e.message]:w.error;
    }finally{
      if(current===task){current=null;render();status.scrollIntoView({block:"nearest"});}
    }
  }
  const usage=node("details"),usageTitle=node("summary"),meter=node("div"),readUsage=node("button");
  readUsage.type="button";
  meter.setAttribute("role","status");
  usage.append(usageTitle,meter,readUsage);
  panel.append(guide,form,status,share,copy,heading,list,refresh,expired,directory,usage);
  let meterTurn=0;
  usage.ontoggle=()=>{if(usage.open)void loadUsage();};
  readUsage.onclick=loadUsage;
  async function loadUsage(){
    const turn=++meterTurn,es=locale()==="es";
    readUsage.disabled=true;
    meter.textContent=w.busy;
    try{
      const r=await apiFetch(path+"/usage",{cache:"no-store",signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw Error();
      const {configured,snapshot,diagnostic}=await r.json();
      if(turn!==meterTurn||panel.hidden)return;
      if(configured===false){
        meter.textContent=es?"Falta conectar Analytics de solo lectura. Los intervalos de ahorro por actividad ya funcionan.":"Connect read-only Analytics. Activity-based savings are active.";
        return;
      }
      if(!snapshot)return showUsageError(meter,diagnostic,es);
      const {level,counts,limits,end}=snapshot;
      const modes=es?["Normal","Ahorro","Ahorro reforzado","Prioridad a operaciones","Ahorro intensivo"]:
        ["Normal","Saving","Extra savings","Prioritize transactions","Maximum savings"];
      meter.replaceChildren(node("p",modes[level]+" · "+(es?"Cuenta completa desde las 00:00 UTC hasta ":"Entire account from 00:00 UTC through ")+new Date(end).toISOString().slice(0,16).replace("T"," ")+" UTC"));
      const names={requests:"Workers",durableRequests:"Durable Objects",rowsRead:es?"Filas leídas":"Rows read",rowsWritten:es?"Filas escritas":"Rows written"};
      for(const [key,title] of Object.entries(names)){
        const n=counts[key],max=limits[key];
        const label=node("label",title+" · "+n.toLocaleString(locale())+" / "+max.toLocaleString(locale())+" ("+(100*n/max).toFixed(2)+" %)");
        label.append(Object.assign(node("progress"),{max,value:n}));
        meter.append(label);
      }
      meter.append(node("p",es?"Estimación con retraso. Los límites de referencia son diarios.":"Delayed estimate. Reference limits reset daily."));
    }catch{
      if(turn===meterTurn)meter.textContent=es?"Medición no disponible. Se mantiene el ahorro por actividad.":"Metrics unavailable. Activity-based savings remain active.";
    }finally{if(turn===meterTurn)readUsage.disabled=false;}
  }
  const deadline=invitationExpiryNotice(copy,hideLink,render);
  function hideLink(){
    deadline.clear();
    active=null;
    share.hidden=copy.hidden=true;
    link.value="";
  }
  function reset(){
    meterTurn++;usage.open=false;meter.replaceChildren();readUsage.disabled=false;
    clearDirectory();
    current?.abort();
    current=null;
    code.value="";
    hideLink();
    status.textContent="";
    entries=deadline.update(locale(),[]);
    list.replaceChildren();
    panel.hidden=true;
    panel.open=false;
  }
  function render(){
    if(language!==locale()){
      hideLink();
      language=locale();
      usageTitle.textContent=language==="es"?"Consumo de Cloudflare":"Cloudflare usage";
      readUsage.textContent=language==="es"?"Consultar consumo":"Check usage";
      w=words[language];
      if(panel.open)void loadDirectory();
      summary.textContent=w.title;
      guide.textContent=w.guide;
      label.replaceChildren(w.code,code);
      share.replaceChildren(w.share,link);
      copy.textContent=w.copy;
      create.textContent=w.create;
      refresh.textContent=w.refresh;
      heading.textContent=w.current;
      status.textContent="";
    }
    entries=deadline.update(language,entries);
    const format=invitationFormat(language).format;
    list.replaceChildren();
    if(!entries.length) list.append(node("li",w.none));
    for(const row of entries){
      const item=node("li",row.id.slice(0,8)+" · "+w.created+" "+format(row.createdAt)+" · "+w.expires+" "+format(row.expiresAt)+" ");
      const revoke=node("button",w.revoke);
      revoke.type="button";
      revoke.disabled=!!current;
      revoke.onclick=()=>{
        if(current || !code.reportValidity() || !window.confirm(w.question)) return;
        void call("revoke",row.id);
      };
      item.append(revoke);
      list.append(item);
    }
    create.disabled=refresh.disabled=code.disabled=!!current;
  }
  async function call(action,id){
    if(current) return;
    const task=current=new AbortController();
    const body=action?JSON.stringify({code:code.value,...(id?{id}:{})}):null;
    if(action==="create") hideLink();
    code.value="";
    render();
    status.textContent=w.busy;
    try{
      const response=await apiFetch(path+(id?"/revoke":""),{cache:"no-store",signal:task.signal,redirect:"error",
        ...(action?{method:"POST",headers:{"content-type":"application/json"},body}:{})});
      const data=await response.json();
      if(task!==current) return;
      if(!response.ok){
        if(id && response.status===404 && data.code==="INVITATION_UNAVAILABLE"){
          if(id===active)hideLink();
          entries=entries.filter(row=>row.id!==id);
          status.textContent=w.stale;
          return;
        }
        if([401,404].includes(response.status) && data.code!=="INVALID_TOTP"){reset();return;}
        throw Error(data.code);
      }
      status.textContent="";
      if(!action){
        if(!data.enabled || !Array.isArray(data.invitations)){reset();return;}
        entries=data.invitations;
        if(active && !entries.some(row=>row.id===active)) deadline.unavailable();
        panel.hidden=false;
        if(!document.querySelector("#books option"))panel.open=true;
        if(panel.open)void loadDirectory();
      }else if(id){
        if(!data.revoked || data.id!==id) throw Error();
        if(id===active) hideLink();
        entries=entries.filter(row=>row.id!==id);
        status.textContent=w.revoked;
      }else{
        if(!/^\/#family-invitation=[a-f0-9]{64}$/.test(data.path) || !data.id || !Number.isSafeInteger(data.expiresAt)) throw Error();
        share.replaceChildren(w.share,link);
        active=data.id;
        deadline.start(data.expiresAt);
        link.value=location.origin+data.path;
        share.hidden=copy.hidden=false;
        link.focus();
        link.select();
        current=null;
        await call();
      }
    }catch(error){
      if(task===current && id===active && error.message!=="INVALID_TOTP" && error.message!=="RATE_LIMIT")hideLink();
      if(task===current) status.textContent=["INVALID_TOTP","RATE_LIMIT","INVITATION_CAPACITY"].includes(error.message)?w[error.message]:w.error;
    }finally{if(current===task){current=null;render();}}
  }
  form.onsubmit=e=>{e.preventDefault();void call("create");};
  refresh.onclick=()=>call();
  copy.onclick=async()=>{
    if(!deadline.fresh()){render();return;}
    const value=link.value;
    if(!value) return;
    try{await navigator.clipboard.writeText(value);if(value===link.value) status.textContent=w.copied;}
    catch{if(value===link.value){link.select();status.textContent=w.manual;}}
  };
  panel.ontoggle=()=>{if(!panel.open){code.value="";hideLink();clearDirectory();}else void loadDirectory();};
  reset();
  return {render,reset,open(){reset();void call();}};
}
