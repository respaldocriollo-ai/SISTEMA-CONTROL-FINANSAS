import { apiFetch as fetch } from "./diagnostic-log.js";
import qrcode from "./vendor/qrcode.mjs";

const copy = {
  es: {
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
  let mode = "invitation";
  let inputToken;
  let challenge;
  let failed = false;
  let generation = 0;

  function render() {
    const words = copy[locale()];
    document.querySelector("#activation-title").textContent = words[mode];
    for (const [id, value] of Object.entries(words)) {
      if (id.startsWith("activation-")) document.getElementById(id).textContent = value;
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
      const result = mode === "invitation"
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
      const result = mode === "invitation"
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
