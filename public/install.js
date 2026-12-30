import {openScreen} from "./screens.js";
import {registerStep} from "./install-register.js";
// Display and copy the stable origin only, never the current URL or any invitation fragment.
const words={
  es:{
    title:"Instalar acceso rápido",welcome:"Tu cuenta ya está lista. Para volver, usa el icono o la página de ingreso. La invitación ya no hace falta.",
    stable:"Página de ingreso de Finansas",copy:"Copiar enlace de ingreso",link:"Enlace de ingreso sin invitación",
    copied:"Enlace de ingreso copiado.",manual:"Selecciona y copia el enlace de ingreso para abrirlo en tu navegador.",
    privacy:"El enlace no contiene tu invitación. Necesitas conexión y, en otro navegador o dispositivo, puede que debas iniciar sesión de nuevo.",
    external:"¿Abriste la invitación desde un chat? Copia el enlace de ingreso y ábrelo en el navegador del dispositivo.",
    ios:"En Safari, toca Compartir y elige Añadir a pantalla de inicio. Si no ves esa opción, revisa Editar acciones. Activa Abrir como app web si aparece y toca Añadir.",
    android:"En Chrome para Android, abre el menú de tres puntos y toca Añadir a pantalla de inicio. Elige Instalar si aparece o crea un acceso directo.",
    mac:"En Safari para Mac, abre Archivo y elige Añadir al Dock si está disponible. También puedes guardar la página de ingreso en Favoritos.",
    desktop:"En Chrome o Edge, usa el icono Instalar de la barra de direcciones o la opción de aplicaciones del menú del navegador. Si no aparece, guarda la página de ingreso en Favoritos.",
    other:"Si no aparece Instalar, guarda la página de ingreso en Marcadores para volver sin usar la invitación.",
    standalone:"Abre Finansas desde su icono. Prepara la caja local antes de trabajar sin conexión.",
    install:"Instalar aplicación",accepted:"Solicitud aceptada. Busca el icono de Finansas en tu dispositivo.",
    dismissed:"Instalación cancelada.",failed:"No se pudo abrir el instalador. Sigue las instrucciones del navegador.",
    installed:"Esta aplicación ya está instalada."
  },
  en:{
    title:"Install quick access",welcome:"Your account is ready. Use the icon or sign-in page to return. You no longer need the invitation.",
    stable:"Finansas sign-in page",copy:"Copy sign-in link",link:"Sign-in link without an invitation",
    copied:"Sign-in link copied.",manual:"Select and copy the sign-in link to open it in your browser.",
    privacy:"This link does not contain your invitation. You need a connection and may need to sign in again in another browser or on another device.",
    external:"Opened your invitation in a chat app? Copy the sign-in link and open it in your device’s browser.",
    ios:"In Safari, tap Share, then Add to Home Screen. If missing, check Edit Actions. Turn on Open as Web App if offered and tap Add.",
    android:"In Chrome for Android, open the three-dot menu and tap Add to Home screen. Choose Install if offered or create a shortcut.",
    mac:"In Safari for Mac, choose File, then Add to Dock if available. You can also bookmark the sign-in page.",
    desktop:"In Chrome or Edge, use the Install icon in the address bar or the apps option in the browser menu. If unavailable, bookmark the sign-in page.",
    other:"If Install is unavailable, bookmark the sign-in page to return without using the invitation.",
    standalone:"Open Finansas from its icon. You need a connection to view your data.",
    install:"Install app",accepted:"Request accepted. Look for the Finansas icon on your device.",
    dismissed:"Installation cancelled.",failed:"The installer could not open. Follow the browser instructions.",
    installed:"This app is already installed."
  }
};

function platform(){
  const ua=navigator.userAgent;
  if(/iphone|ipad|ipod/i.test(ua)||(navigator.platform==="MacIntel"&&navigator.maxTouchPoints>1))return "ios";
  if(/android/i.test(ua))return "android";
  if(/chrome|chromium|edg/i.test(ua))return "desktop";
  return /safari/i.test(ua)?"mac":"other";
}

function enableOfflineNotice(){
  try{
    if(window.isSecureContext && navigator.serviceWorker)
      navigator.serviceWorker.register("/pwa-service-worker.js",{scope:"/",updateViaCache:"none"}).catch(()=>{});
  }catch{ /* A blocked registration must not prevent normal sign-in. */ }
}

export function createInstallation(locale){
  // Let the synchronous invitation bootstrap remove temporary URL parameters first.
  queueMicrotask(enableOfflineNotice);
  const get=id=>document.getElementById(id);
  const panel=get("install-panel"),welcome=get("install-welcome"),install=get("install-button");
  const status=get("install-status"),link=get("stable-login-link"),help=get("install-help");
  const quick=get("quick-install");
  const mode=matchMedia("(display-mode: standalone)");
  const standalone=()=>mode.matches||navigator.standalone===true;
  const copy=document.createElement("button"),manual=document.createElement("input");
  const copied=document.createElement("p"),privacy=document.createElement("p"),external=document.createElement("p");
  const stableUrl=new URL("/",location.origin).href;
  copy.id="copy-login-link";
  copy.type="button";
  manual.id="manual-login-link";
  manual.readOnly=true;
  manual.value=stableUrl;
  manual.spellcheck=false;
  copied.id="copy-login-status";
  copied.setAttribute("role","status");
  status.tabIndex=-1;
  link.parentElement.after(copy,manual,copied,external);
  panel.append(privacy);
  const setup=registerStep(panel,locale);
  let prompt,choice,copyResult,busy=false,generation=0;
  function render(){
    const w=words[locale()];
    const installed=standalone()||choice==="installed";
    const os=platform();
    get("install-title").textContent=w.title;
    welcome.textContent=w.welcome;
    link.textContent=w.stable;
    copy.textContent=w.copy;
    copied.textContent=copyResult?w[copyResult]:"";
    copied.hidden=!copyResult;
    manual.hidden=copyResult!=="manual";
    manual.setAttribute("aria-label",w.link);
    external.textContent=w.external;
    external.hidden=installed||!["ios","android"].includes(os);
    privacy.textContent=w.privacy;
    help.textContent=installed?w.standalone:w[os];
    quick.hidden=installed;
    quick.disabled=busy;
    quick.querySelector("span").textContent=w.install;
    install.textContent=w.install;
    install.disabled=busy;
    install.hidden=installed||(!busy&&!prompt);
    status.textContent=installed?w.installed:choice?w[choice]:"";
  }
  copy.onclick=async()=>{
    const turn=generation;
    if(copy.getAttribute("aria-disabled")==="true")return;
    copy.setAttribute("aria-disabled","true");
    try{
      await navigator.clipboard.writeText(stableUrl);
      if(turn===generation)copyResult="copied";
    }catch{
      if(turn===generation)copyResult="manual";
    }finally{
      if(turn===generation){
        copy.removeAttribute("aria-disabled");
        render();
        if(copyResult==="manual"&&panel.open){manual.focus();manual.select();}
      }
    }
  };
  function capture(event){
    event.preventDefault();
    if(standalone()||choice==="installed")return;
    prompt=event;
    choice=undefined;
    render();
  }
  function installed(){
    const focused=document.activeElement===install;
    prompt=undefined;
    choice="installed";
    render();
    if(focused)status.focus();
    void setup.start();
  }
  mode.addEventListener?.("change",render);
  quick.onclick=()=>{
    if(!openScreen(panel))return;
    panel.open=true;
    panel.querySelector("summary").focus();
    panel.scrollIntoView({block:"nearest"});
    // Keep the native prompt in the same user gesture. Other browsers show their own instructions.
    if(prompt && !busy)install.click();
    else if(!busy)void setup.start();
  };
  install.onclick=async()=>{
    if(!prompt||busy||standalone())return;
    const current=prompt,turn=generation,wasFocused=document.activeElement===install;
    busy=true;
    prompt=undefined;
    render();
    let outcome="failed";
    try{
      await current.prompt();
      outcome=(await current.userChoice).outcome==="accepted"?"accepted":"dismissed";
    }catch{ /* Give manual instructions, never display browser error details. */ }
    finally{
      const focused=document.activeElement===install||(wasFocused&&document.activeElement===document.body);
      busy=false;
      if(turn===generation&&choice!=="installed"&&!prompt)choice=outcome;
      render();
      if(outcome==="accepted"&&turn===generation&&choice!=="installed")void setup.start();
      if(focused&&turn===generation&&panel.open)(install.hidden?status:install).focus();
    }
  };
  return {render,capture,installed,
    enableRegister(allowed){
      setup.allow(allowed);
      if(allowed&&standalone())void setup.start(true);
    },
    reset(){
      try{navigator.serviceWorker?.controller?.postMessage("finansas:reset");}catch{ /* Storage may be unavailable. */ }
      setup.reset();
      generation++;
      copyResult=undefined;
      copy.removeAttribute("aria-disabled");
      welcome.hidden=true;
      panel.open=false;
      if(choice!=="installed")choice=undefined;
      render();
    },
    offer(){
      if(standalone()||choice==="installed")return;
      welcome.hidden=false;
      if(!openScreen(panel))return;
      panel.open=true;
      panel.querySelector("summary").focus();
    }
  };
}
