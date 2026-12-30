import {profile,read,derive,commit,registerDevice} from "./offline-store.js";
import {who,prepare,catalog,epoch} from "./offline-package.js";

const node=(tag,text="")=>Object.assign(document.createElement(tag),{textContent:text});
const field=(title,input)=>{
  const label=node("label",title);
  label.append(input);
  return label;
};
export function registerStep(panel,locale){
  const box=node("section");
  box.id="install-local";
  box.hidden=true;
  panel.querySelector("#install-status").after(box);
  const t=(es,en)=>locale()==="es"?es:en;
  let turn=0,eligible=false;
  const reset=()=>{
    turn++;
    box.replaceChildren();
    box.hidden=true;
  };
  panel.addEventListener("toggle",()=>{if(!panel.open)reset();});
  function show(message){
    const heading=node("h3",t("2 · Preparar la caja sin conexión","2 · Prepare the offline register"));
    const status=node("p",message);
    status.setAttribute("role","status");
    box.replaceChildren(heading,status);
    box.hidden=false;
    return status;
  }
  async function start(auto=false){
    if(!eligible||!box.hidden)return;
    const token=++turn;
    if(!auto)show(t("Verificando el dispositivo…","Checking device…"));
    try{
      const user=await who();
      const id=await profile(user.username);
      const previous=await read(id);
      if(turn!==token)return;
      if(auto&&previous)return;
      panel.open=true;
      if(previous){
        show(t("Ya hay una caja cifrada para este usuario. Ábrela para actualizarla sin perder pendientes.","This user already has an encrypted register. Open it to refresh without losing pending entries."));
        return;
      }
      const status=show(t("Usa una clave local distinta a tu contraseña. Si instalaste el ícono, comprueba la preparación también desde ese ícono.","Use a separate local key. Check readiness from your installed icon too."));
      const form=node("form");
      const password=()=>Object.assign(node("input"),{type:"password",minLength:10,maxLength:128,required:true,autocomplete:"new-password"});
      const first=password(),again=password(),days=node("select");
      first.dataset.helpKey="localKey";again.dataset.helpKey="repeatKey";days.dataset.helpKey="duration";
      for(const n of [1,3,7])days.append(new Option(n+t(n===1?" día":" días",n===1?" day":" days"),String(n),false,n===3));
      const submit=node("button",t("Descargar y proteger la caja","Download and secure register"));
      form.append(field(t("Clave local · mínimo 10 caracteres","Local key · minimum 10 characters"),first),
        field(t("Repite la clave local","Repeat local key"),again),field(t("Plazo sin conexión","Offline access"),days),submit);
      box.append(form);
      if(!auto)box.scrollIntoView({block:"nearest"});
      form.onsubmit=async event=>{
        event.preventDefault();
        if(submit.disabled)return;
        if(first.value!==again.value){status.textContent=t("Las claves no coinciden.","Keys do not match.");return;}
        submit.disabled=true;
        const span=Number(days.value);
        status.textContent=t("Descargando funciones y permisos…","Downloading features and permissions…");
        try{
          const key=await derive(first.value);
          first.value=again.value="";
          const books=await catalog(user);
          if(!books.length){status.textContent=t("Primero necesitas acceso a una caja y un rubro.","You need access to a register and category first.");return;}
          await prepare();
          const live=await who();
          if(token!==turn||user.binding!==live.binding)throw Error();
          const state={id,key,rev:0};
          await commit(state,{binding:user.binding,days:span,books,entries:[],last:null,
            checked:live.now,until:Math.min(live.until,live.now+span*86400000),epoch:epoch()});
          if(token!==turn)return;
          form.remove();
          status.textContent=books.some(b=>b.supplies===null)?
            t("Caja preparada. Falta algún catálogo de insumos. Abre la caja local con internet para descargarlo.",
              "Register ready. A supplies catalog is missing. Open the local register online to download it."):
            t("Caja preparada. Ya puedes registrar movimientos sin internet.","Register ready. You can record entries offline.");
          if(window.PublicKeyCredential){
            const enable=node("button",t("Activar el bloqueo de pantalla del equipo","Enable device screen lock"));
            enable.type="button";
            box.append(enable);
            enable.onclick=async()=>{
              if(enable.disabled)return;
              enable.disabled=true;
              try{
                state.key.native=await registerDevice(state);
                if(token!==turn)return;
                await commit(state,state.value);
                status.textContent=t("Caja lista con desbloqueo del dispositivo.","Register ready with device unlock.");
                enable.remove();
              }catch{
                status.textContent=t("Caja preparada. Usa tu clave local. El equipo no completó el desbloqueo.","Register ready. Use your local key. Device unlock did not complete.");
                enable.disabled=false;
              }
            };
            setTimeout(()=>{enable.onclick=null;enable.remove();},120000);
          }
        }catch{
          status.textContent=t("No se confirmó la preparación. Revisa tu conexión o abre la caja existente.","Setup not confirmed. Check your connection or open your existing register.");
        }finally{submit.disabled=false;}
      };
    }catch(e){
      if(token===turn&&!auto)show(e.message==="AUTH"?t("Para preparar la caja, inicia sesión marcando «Confiar en este dispositivo».","Sign in with Trust this device enabled to prepare the register."):
        t("No se pudo preparar la caja. Verifica la conexión.","Could not prepare the register. Check your connection."));
    }
  }
  return {start,reset,allow(value){eligible=value;if(!value)reset();}};
}
