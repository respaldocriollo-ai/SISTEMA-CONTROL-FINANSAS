const words={
  es:{
    active:"Ver equipos activos",history:"Ver bloqueos de los últimos 30 días",blocked:"Confianza retirada",
    expired:"La confianza venció, pero sigue abierta una sesión. Puedes bloquear el acceso.",
    historyHelp:"Bloqueos de los últimos 30 días, incluidos los de recuperación de cuenta. Solo aparecen personas a las que aún puedes ayudar. Para volver a confiar se necesita una nueva autenticación.",
    sessionHelp:"Una sesión vigente no indica actividad en este instante. Si pierden un dispositivo, bloquéalo y revisen Telegram por separado.",
    withSession:"Con sesión vigente",withoutSession:"Sin sesiones vigentes",noneBlocked:"Sin bloqueos en los últimos 30 días.",
    current:"Esta sesión",empty:"Sin dispositivos de confianza activos.",created:"Alta",expires:"Vence",unnamed:"Sin nombre",
    rename:"Cambiar nombre",save:"Guardar nombre",cancel:"Cancelar",name:"Nombre del dispositivo",block:"Bloquear",
    saved:"Nombre actualizado. Se mantiene el vencimiento.",removed:"Dispositivo bloqueado.",busy:"Consultando…",
    help:"El nombre será visible para quienes pueden ayudarte a recuperar el acceso. Evita datos personales. Cambiarlo conserva los seis meses de confianza originales.",
    ownWarning:"Vas a bloquear el dispositivo de esta sesión. Se cerrará la sesión actual. ¿Continuar?",
    warning:"Se cerrarán las sesiones asociadas al dispositivo. El bloqueo por sí solo no desconecta Telegram. ¿Continuar?",
    changed:"El dispositivo cambió, venció o fue bloqueado. Actualiza la lista.",
    invalid:"Elige un nombre visible de hasta 80 caracteres sin caracteres de control.",
    retry:"Actualizar dispositivos",next:"Más antiguos",back:"Más recientes",failed:"No se pudo verificar el cambio. Actualiza la lista antes de repetirlo."
  },
  en:{
    active:"Show active devices",history:"Show blocks from the past 30 days",blocked:"Trust revoked",
    expired:"Trust expired, but a session is still open. You can block access.",
    historyHelp:"Blocks from the past 30 days, including account recovery. Only people you can still assist are shown. Restoring trust requires fresh authentication.",
    sessionHelp:"A valid session does not imply activity right now. For a lost device, block access and check Telegram separately.",
    withSession:"Valid session",withoutSession:"No valid sessions",noneBlocked:"No blocks in the past 30 days.",
    current:"This session",empty:"No active trusted devices.",created:"Added",expires:"Expires",unnamed:"Unnamed",
    rename:"Rename",save:"Save name",cancel:"Cancel",name:"Device name",block:"Block",
    saved:"Name updated. The expiry date is unchanged.",removed:"Device blocked.",busy:"Checking…",
    help:"People who can help you recover access can see this label. Avoid personal details. Renaming preserves the original six months of trust.",
    ownWarning:"You are blocking the device used by this session. You will be signed out. Continue?",
    warning:"Sessions linked to this device will end. Blocking alone does not disconnect Telegram. Continue?",
    changed:"This device changed, expired or was blocked. Refresh the list.",
    invalid:"Use a visible name of up to 80 characters without control characters.",
    retry:"Refresh devices",next:"Older",back:"Newer",failed:"Could not verify the change. Refresh the list before retrying."
  }
};
const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
function button(label,fn){
  return Object.assign(node("button",label),{type:"button",onclick:fn});
}

export function createDeviceList(api,locale,own){
  const list=document.querySelector(own?"#devices":"#family-device-list");
  const controls=node("div"),status=own?document.querySelector("#devices-status"):node("p");
  if(!own)list.before(status);
  status.setAttribute("role","status");
  const help=node("p");
  const filter=node("div");
  list.before(filter,help);
  list.after(controls);
  const root=own?"auth/devices":"device-management";
  let ownerView,query,rows=[],stack=[],next,version=0,message,busy,editing,draft,language;
  function reset(){
    ++version;
    ownerView=query=next=editing=draft=message=null;
    busy=false;
    rows=[];stack=[];
    render();
  }
  async function load(pages=[],success){
    if(busy || query==null)return;
    const id=++version;
    busy=true;
    editing=draft=null;
    render();
    try{
      const after=pages.length?(query?"&":"?")+"after="+encodeURIComponent(pages.at(-1)):"";
      const data=await api(root+query+(ownerView?"&view="+ownerView:"")+after,"GET");
      if(version!==id)return;
      if(ownerView && data.devices.some(row=>typeof row.hasSession!=="boolean" ||
          (ownerView==="blocked")!==Number.isSafeInteger(row.blockedAt)))throw Error();
      rows=data.devices;
      stack=pages;
      next=data.nextCursor;
      message=success;
    }catch{
      if(version!==id)return;
      rows=[];stack=[];next=null;
      message="failed";
    }finally{if(version===id){busy=false;render();}}
  }
  async function change(device,label){
    if(busy||query==null)return;
    const id=++version;
    busy=true;
    render();
    try{
      const path=root+"/"+encodeURIComponent(device.id)+query;
      if(label)await api(path,"PATCH",{label,previous:device.label});
      else await api(path,"DELETE");
      if(id!==version)return;
      if(!label && own && device.current){
        // Revoking the current trust terminates this session on the server.
        try{const channel=new BroadcastChannel("finansas.session");channel.postMessage("changed");channel.close();}catch{}
        location.reload();
        return;
      }
      busy=false;
      await load(label||rows.length>1?stack:stack.slice(0,-1),label?"saved":"removed");
    }catch(error){
      if(version!==id)return;
      busy=false;
      editing=draft=null;
      rows=[];stack=[];next=null;
      message=["DEVICE_CHANGED","NOT_FOUND"].includes(error.message)?"changed":"failed";
      render();
    }
  }
  function render(){
    language=locale();
    const w=words[language];
    controls.replaceChildren();list.replaceChildren();
    const blocked=ownerView==="blocked";
    filter.replaceChildren();
    help.hidden=(!own && !ownerView) || query==null;
    help.textContent=own?w.help:blocked?w.historyHelp:w.sessionHelp;
    if(ownerView && !busy)filter.append(button(blocked?w.active:w.history,()=>{
      ownerView=blocked?"active":"blocked";
      rows=[];stack=[];next=message=null;
      void load();
    }));
    status.textContent=query==null?"":busy?w.busy:message?w[message]:rows.length?"":blocked?w.noneBlocked:w.empty;
    if(query==null||busy)return;
    const format=new Intl.DateTimeFormat(language,{dateStyle:"medium",timeStyle:"long"});
    for(const device of rows){
      const item=node("li");
      const description=[device.username,device.label||w.unnamed,device.current?w.current:null].filter(Boolean).join(" · ");
      const dates=blocked?w.blocked+" "+format.format(device.blockedAt):w.created+" "+format.format(device.createdAt)+" · "+w.expires+" "+format.format(device.expiresAt);
      item.append(node("strong",description),node("div",dates));
      if(ownerView)item.append(node("span",device.hasSession?w.withSession:w.withoutSession));
      if(device.trustExpired)item.append(node("p",w.expired));
      if(blocked){list.append(item);continue;}
      if(own && editing===device.id){
        const form=node("form"),label=node("label",w.name);
        const input=Object.assign(node("input"),{required:true,maxLength:80,name:"deviceLabel",value:draft,autocomplete:"off"});
        input.oninput=()=>{draft=input.value;};
        label.append(input);
        const cancel=button(w.cancel,()=>{editing=draft=null;render();});
        form.append(label,Object.assign(node("button",w.save),{type:"submit"}),cancel);
        form.onsubmit=e=>{
          e.preventDefault();
          const value=draft.trim().normalize("NFC");
          if(!value || value.length>80 || /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}\p{Cs}]/u.test(draft)){
            status.textContent=w.invalid;input.focus();return;
          }
          void change(device,value);
        };
        item.append(form);
      }else if(!editing){
        if(own && !device.trustExpired)item.append(button(w.rename,()=>{
          editing=device.id;draft=device.label;message=null;
          render();
          list.querySelector("input").focus();
        }));
        item.append(button(w.block,()=>{
          if(window.confirm(description+"\n"+dates+"\n"+(device.current?w.ownWarning:w.warning)))void change(device);
        }));
      }
      list.append(item);
    }
    if(editing)return;
    if(stack.length)controls.append(button(w.back,()=>load(stack.slice(0,-1))));
    if(next)controls.append(button(w.next,()=>load([...stack,next])));
    controls.append(button(w.retry,()=>load()));
  }
  return {
    reset,open(suffix="",owner=false){reset();query=suffix;ownerView=!own && owner?"active":null;return load();},
    render(){if(language!==locale())render();}
  };
}
