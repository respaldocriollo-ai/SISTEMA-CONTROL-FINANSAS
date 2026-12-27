import {currencyCatalog,localizedCurrencyName} from "./currency-catalog.js";
import { apiFetch as fetch } from "./diagnostic-log.js";
import qrcode from "./vendor/qrcode.mjs";

const copy = {
  es: {
    household:"Crear mi familia independiente","activation-house":"Configura tu hogar","activation-family-name":"Nombre de la familia",
    "activation-home-name":"Nombre del hogar","activation-currency":"Moneda","activation-zone":"Zona horaria",
    "activation-fixed":"Confirmo la moneda del hogar. Será la misma para todos sus miembros y no se convertirá.",
    recoveryEffect:"Al confirmar se cerrarán las sesiones anteriores y se desvinculará Telegram. Si perdiste tu teléfono, protege tu cuenta de Telegram antes de volver a vincularla.",
    invitation: "Aceptar invitación", recovery: "Recuperar acceso", replacement: "Configurar el nuevo dispositivo", current: "Contraseña actual", deviceName: "Nombre del dispositivo de confianza",
    "activation-user": "Usuario", "activation-password": "Contraseña nueva",
    "activation-backup": "Código de respaldo", "activation-next": "Continuar",
    "activation-qr-label": "Escanea el QR con tu aplicación de autenticación o usa la clave manual.",
    "activation-code": "Código del autenticador", "activation-confirm": "Confirmar",
    "activation-codes-title": "Guarda tus códigos de respaldo",
    "activation-codes-description": "Se muestran una sola vez. Cada código funciona una sola vez.",
    "activation-done": "Ir a mis espacios", "activation-back": "Volver al ingreso",
    error: "No se pudo verificar la solicitud. Revisa los datos o vuelve a intentarlo.",
  },
  en: {
    household:"Create my independent household","activation-house":"Set up your household","activation-family-name":"Family name",
    "activation-home-name":"Household name","activation-currency":"Currency","activation-zone":"Time zone",
    "activation-fixed":"I confirm the household currency. All members will use it without conversion.",
    recoveryEffect:"Confirming ends previous sessions and unlinks Telegram. If you lost your phone, secure your Telegram account before linking it again.",
    invitation: "Accept invitation", recovery: "Recover access", replacement: "Set up your new device", current: "Current password", deviceName: "Trusted device name",
    "activation-user": "Username", "activation-password": "New password",
    "activation-backup": "Backup code", "activation-next": "Continue",
    "activation-qr-label": "Scan the QR with your authenticator app or use the manual key.",
    "activation-code": "Authenticator code", "activation-confirm": "Confirm",
    "activation-codes-title": "Save your backup codes",
    "activation-codes-description": "Shown once. Each code can only be used once.",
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
  const family=document.getElementById("activation-family");
  const {currency,timeZone,acceptCurrency}=start.elements;
  currency.onchange=()=>{acceptCurrency.checked=false;};
  let language;
  let mode = "invitation";
  let inputToken;
  let challenge;
  let failed = false;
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
    status.textContent = failed ? words.error : "";
  }

  function close() {
    generation++;
    pane.hidden = true;
    qr.removeAttribute("src");
    key.textContent = "";
    codes.replaceChildren();
    start.reset();
    confirm.reset();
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
    start.elements.username.focus();
    render();
  }

  async function post(route, body) {
    const response = await fetch("/api/v1/" + route, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
    });
    if (!response.ok) throw new Error();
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
      start.reset();
      start.hidden = true;
      confirm.hidden = false;
      confirm.elements.code.focus();
    } catch {
      if (requestGeneration === generation) failed = true;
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
    } catch {
      if (requestGeneration === generation) failed = true;
    } finally {
      submit.disabled = false;
      render();
    }
  });

  backButton.addEventListener("click", () => { close(); back(); });
  document.querySelector("#activation-done").addEventListener("click", () => {
    const completedMode = mode;
    close();
    enter(completedMode);
  });
  return { open, render };
}
