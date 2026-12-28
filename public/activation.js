import {currencyCatalog,localizedCurrencyName} from "./currency-catalog.js";
import { apiFetch as fetch } from "./diagnostic-log.js";
import qrcode from "./vendor/qrcode.mjs";

const copy = {
  es: {
    household:"Crear mi familia independiente","activation-house":"Configura tu hogar","activation-family-name":"Nombre de la familia",
    "activation-home-name":"Nombre del hogar","activation-currency":"Moneda","activation-zone":"Zona horaria",
    "activation-fixed":"Confirmo la moneda del hogar. Será la misma para todos sus miembros y no se convertirá.",
    recoveryEffect:"Al confirmar se cerrarán las sesiones anteriores y se desvinculará Telegram. Si perdiste tu teléfono, protege tu cuenta de Telegram antes de volver a vincularla.",
    existing:"¿Ya tienes usuario? Inicia sesión desde la página principal. La invitación solo se usa para crear tu cuenta.",
    unavailable:"No se puede usar esta invitación. Si ya creaste tu cuenta, inicia sesión. Si no terminaste el registro, pide a quien te invitó que revise el enlace y te envíe otro si hace falta.",
    login:"Ir a iniciar sesión",
    invitation: "Aceptar invitación", recovery: "Recuperar acceso", replacement: "Configurar el nuevo dispositivo", current: "Contraseña actual", deviceName: "Nombre del dispositivo de confianza",
    "activation-user": "Usuario", "activation-password": "Contraseña nueva",
    "activation-backup": "Código de respaldo", "activation-next": "Continuar",
    "activation-qr-label": "Escanea el QR con tu aplicación de autenticación o usa la clave manual.",
    "activation-code": "Código del autenticador", "activation-confirm": "Confirmar",
    "activation-codes-title": "Guarda tus códigos de respaldo",
    "activation-codes-description": "Se muestran una sola vez. Cada código funciona una sola vez.",
    "activation-relink": "Volver a vincular Telegram",
    "activation-relink-note": "Guarda los códigos antes de continuar. Si perdiste el teléfono, cierra su sesión en Telegram desde Ajustes → Dispositivos. Puedes vincular tu chat ahora o más tarde desde Mi Telegram.",
    "activation-done": "Ir a mis espacios", "activation-back": "Volver al ingreso",
    error: "No se pudo verificar la solicitud. Revisa los datos o vuelve a intentarlo.",
  },
  en: {
    household:"Create my independent household","activation-house":"Set up your household","activation-family-name":"Family name",
    "activation-home-name":"Household name","activation-currency":"Currency","activation-zone":"Time zone",
    "activation-fixed":"I confirm the household currency. All members will use it without conversion.",
    recoveryEffect:"Confirming ends previous sessions and unlinks Telegram. If you lost your phone, secure your Telegram account before linking it again.",
    existing:"Already have an account? Sign in from the home page. The invitation is only for creating your account.",
    unavailable:"This invitation is unavailable. If you already created your account, sign in. If you did not finish signing up, ask the sender to check the link and send a new one if needed.",
    login:"Go to sign in",
    invitation: "Accept invitation", recovery: "Recover access", replacement: "Set up your new device", current: "Current password", deviceName: "Trusted device name",
    "activation-user": "Username", "activation-password": "New password",
    "activation-backup": "Backup code", "activation-next": "Continue",
    "activation-qr-label": "Scan the QR with your authenticator app or use the manual key.",
    "activation-code": "Authenticator code", "activation-confirm": "Confirm",
    "activation-codes-title": "Save your backup codes",
    "activation-codes-description": "Shown once. Each code can only be used once.",
    "activation-relink": "Reconnect Telegram",
    "activation-relink-note": "Save your codes before continuing. If you lost your phone, terminate its Telegram session in Settings → Devices. Reconnect now or later from My Telegram.",
    "activation-done": "Open my workspaces", "activation-back": "Back to sign in",
    error: "Could not verify the request. Check your details or try again.",
  },
};

export function createActivation({ locale, enter, back, hide }) {
  const pane = document.querySelector("#activation");
  const start = document.querySelector("#activation-start");
  const confirm = document.querySelector("#activation-verify");
  const complete = document.querySelector("#activation-complete");
  const qr = document.querySelector("#activation-qr");
  const key = document.querySelector("#activation-key");
  const codes = document.querySelector("#activation-codes");
  const status = document.querySelector("#activation-status");
  const backButton = document.querySelector("#activation-back");
  const existing=document.createElement("p");
  existing.id="activation-existing";
  start.before(existing);
  const family=document.getElementById("activation-family");
  const {currency,timeZone,acceptCurrency}=start.elements;
  currency.onchange=()=>{acceptCurrency.checked=false;};
  let language;
  let mode = "invitation";
  let inputToken;
  let challenge;
  let failed = false;
  let unavailable=false;
  let generation = 0;

  function render() {
    const words = copy[locale()];
    if(mode==="household" && language!==locale()){
      language=locale();
      const previous=currency.value || "USD";
      currency.replaceChildren(...currencyCatalog.map(({code})=>new Option(code+" — "+localizedCurrencyName(code,language),code,code==="USD",code===previous)));
    }
    document.querySelector("#activation-title").textContent = words[mode];
    for (const [id, value] of Object.entries(words)) {
      if (id.startsWith("activation-")) document.getElementById(id).textContent = value;
    }
    if (mode === "replacement" || mode === "recovery") {
      document.querySelector("#activation-qr-label").textContent+=" "+words.recoveryEffect;
    }
    if (mode === "replacement") document.querySelector("#activation-password").textContent = words.current;
    document.querySelector("#replacement-device-name").textContent = words.deviceName;
    const invite=mode==="invitation" || mode==="household";
    document.getElementById("relink-option").hidden=invite;
    existing.hidden=!invite || start.hidden;
    existing.textContent=existing.hidden?"":words.existing;
    if(invite && confirm.hidden) backButton.textContent=words.login;
    status.textContent = unavailable ? words.unavailable : failed ? words.error : "";
  }

  function close() {
    generation++;
    pane.hidden = true;
    qr.removeAttribute("src");
    key.textContent = "";
    codes.replaceChildren();
    start.reset();
    confirm.reset();
    unavailable=failed=false;
    inputToken = undefined;
    challenge = undefined;
  }

  function open(kind, token) {
    close();
    mode = kind;
    family.disabled=family.hidden=kind!=="household";
    if(kind==="household"){
      const zone=Intl.DateTimeFormat().resolvedOptions().timeZone;
      const zones=new Set(["America/Guayaquil",zone,"UTC",...(Intl.supportedValuesOf?.("timeZone")??[])]);
      timeZone.replaceChildren(...Array.from(zones,key=>new Option(key,key)));
      timeZone.value=zone;
    }
    inputToken = token;
    failed = false;
    start.hidden = false;
    confirm.hidden = true;
    complete.hidden = true;
    backButton.hidden = false;
    document.querySelector("#activation-backup-row").hidden = kind !== "recovery";
    start.elements.backup.required = kind === "recovery";
    document.querySelector("#replacement-device-row").hidden = kind !== "replacement";
    confirm.elements.deviceName.required = kind === "replacement";
    start.elements.password.minLength = kind === "replacement" ? 1 : 12;
    start.elements.password.autocomplete = kind === "replacement" ? "current-password" : "new-password";
    hide();
    pane.hidden = false;
    const invite=kind==="invitation" || kind==="household";
    if(invite){
      existing.after(backButton);
      if(!token) return rejectInvitation();
    }else status.after(backButton);
    render();
    if(invite) backButton.focus();
    else start.elements.username.focus();
  }

  function rejectInvitation(){
    close();
    unavailable=true;
    pane.hidden=false;
    start.hidden=confirm.hidden=complete.hidden=true;
    status.after(backButton);
    backButton.hidden=false;
    render();
    backButton.focus();
  }

  function handleFailure(error){
    if((mode==="invitation" || mode==="household") && error.message==="INVITATION_UNAVAILABLE") rejectInvitation();
    else failed=true;
  }

  async function post(route, body) {
    const response = await fetch("/api/v1/" + route, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    if (!response.ok) {
      const data=await response.json().catch(()=>null);
      throw new Error(data?.code==="INVITATION_UNAVAILABLE"?"INVITATION_UNAVAILABLE":"REQUEST_FAILED");
    }
    return response.json();
  }

  start.addEventListener("submit", async event => {
    event.preventDefault();
    const requestGeneration = generation;
    const submit = start.querySelector("button");
    const values = new FormData(start);
    submit.disabled = true;
    failed = false;
    render();
    try {
      const username = values.get("username");
      const password = values.get("password");
      const result = mode==="household"
        ? await post("platform/invitations/enroll",{username,password,token:inputToken,
          familyName:values.get("familyName"),homeName:values.get("homeName"),currency:values.get("currency"),timeZone:values.get("timeZone")})
        : mode === "invitation"
        ? await post("invitations/enroll", { username, password, token: inputToken })
        : await post("auth/recovery", mode === "replacement"
          ? { username, currentPassword: password, backupCode: inputToken }
          : { username, newPassword: password, backupCode: values.get("backup") });
      if (requestGeneration !== generation) return;
      const image = qrcode(0, "M");
      image.addData(result.uri);
      image.make();
      qr.src = image.createDataURL(4, 12);
      key.textContent = result.setupKey;
      challenge = result.enrollment ?? result.recovery;
      inputToken=undefined;
      status.after(backButton);
      start.reset();
      start.hidden = true;
      confirm.hidden = false;
      confirm.elements.code.focus();
    } catch (error) {
      if (requestGeneration === generation) handleFailure(error);
    } finally {
      submit.disabled = false;
      render();
    }
  });

  confirm.addEventListener("submit", async event => {
    event.preventDefault();
    const requestGeneration = generation;
    const submit = confirm.querySelector("button");
    const code = confirm.elements.code.value;
    submit.disabled = true;
    failed = false;
    render();
    try {
      const result = mode==="household"
        ? await post("platform/invitations/confirm",{enrollment:challenge,code})
        : mode === "invitation"
        ? await post("invitations/confirm", { enrollment: challenge, code })
        : await post("auth/recovery/confirm", { recovery: challenge, code, deviceName: confirm.elements.deviceName.value });
      if (requestGeneration !== generation) return;
      qr.removeAttribute("src");
      key.textContent = "";
      codes.replaceChildren(...result.backupCodes.map(value => {
        const item = document.createElement("li");
        item.textContent = value;
        return item;
      }));
      confirm.reset();
      confirm.hidden = true;
      backButton.hidden = true;
      complete.hidden = false;
      document.querySelector("#activation-done").focus();
    } catch (error) {
      if (requestGeneration === generation) handleFailure(error);
    } finally {
      submit.disabled = false;
      render();
    }
  });

  backButton.addEventListener("click", () => { close(); back(mode); });
  document.querySelector("#activation-relink").addEventListener("click", () => {
    if (pane.hidden || complete.hidden || !["recovery","replacement"].includes(mode)) return;
    close();
    enter(mode,true);
  });
  document.querySelector("#activation-done").addEventListener("click", () => {
    const completedMode = mode;
    close();
    enter(completedMode);
  });
  return { open, render };
}
