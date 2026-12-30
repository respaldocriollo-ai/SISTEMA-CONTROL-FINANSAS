import {openScreen} from "./screens.js";
import qrcode from "./vendor/qrcode.mjs";
import {apiFetch} from "./diagnostic-log.js";

const copy = {
  es: {
    title:"Mi Telegram", scope:"Cada Telegram se vincula a un solo usuario de Finansas a la vez. Para cambiar de usuario, primero pulsa Desvincular Telegram en el perfil anterior.",
    pilot:"Guarda los permisos de cada espacio. Escribe Hola en tu chat privado para ver los botones o toca Ayuda para ver ejemplos. No envíes datos personales.",
    disabled:"La integración con Telegram está desactivada en este entorno.",
    loading:"Consultando el vínculo…", saving:"Procesando…", unlinked:"Sin vincular.", linked:"Chat privado vinculado.",
    pending:"Pendiente de confirmación.", expired:"El enlace caducó. Actualiza el estado para empezar de nuevo.",
    start:"Vincular Telegram", chat:"Abrir chat privado en Telegram ↗", cancel:"Cancelar solicitud", revoke:"Desvincular Telegram",
    reload:"Actualizar estado", confirm:"Confirmar vínculo", code:"Código de ocho dígitos del bot", until:"Válido hasta",
    private:"Escanea el QR o abre el chat en este dispositivo. Pulsa Iniciar. Escribe aquí el código que recibas en tu chat privado. No compartas el QR, el enlace ni el código.",
    resume:"Si no abriste el chat antes de cerrar el panel, cancela la solicitud y crea otra.",
    remove:"¿Desvincular Telegram de este usuario? Se descartarán los borradores del chat. Tus movimientos guardados se conservarán.", cancelled:"Solicitud cancelada.", revoked:"Chat desvinculado.",
    invalid:"Código incorrecto o caducado. Revisa el mensaje del bot.", limit:"Demasiados intentos. Espera antes de volver a intentarlo.",
    changed:"El estado cambió. Pulsa Actualizar estado.", error:"No se pudo verificar el vínculo. Pulsa Actualizar estado.",
    signIn:"Vuelve a iniciar sesión para gestionar Telegram.",
    permissions:"Permisos para este espacio", access:"Acciones permitidas", alias:"Alias del espacio",
    format:"De 1 a 32 caracteres con letras a–z, números, guion o guion bajo. El alias es único y queda fijo al guardar.",
    methods:"Gastos y resúmenes juntos permiten consultar el desglose por método de pago. El turno solo incluye tus propios registros vigentes de hoy.",
    income:"Registrar ingresos y atenciones", shift:"Consultar mis movimientos del día por caja", expense:"Registrar gastos", report:"Consultar resúmenes", save:"Guardar permisos", saved:"Permisos guardados.",
    conflict:"El alias ya está en uso o cambió el acceso. Actualiza el estado y revisa el alias.",
    scopeError:"No se pudieron verificar los permisos de este espacio. Pulsa Actualizar estado.",
  },
  en: {
    title:"My Telegram", scope:"You can link your Telegram to one Finansas account at a time. To switch accounts, select Unlink Telegram in the previous profile first.",
    pilot:"Save permissions for each workspace. Send Hello in private chat for buttons or tap Help for examples. Avoid personal data.",
    disabled:"Telegram integration is disabled in this environment.",
    loading:"Checking connection…", saving:"Processing…", unlinked:"Not linked.", linked:"Private chat linked.",
    pending:"Awaiting confirmation.", expired:"The link expired. Refresh the status to start again.",
    start:"Link Telegram", chat:"Open private chat in Telegram ↗", cancel:"Cancel request", revoke:"Unlink Telegram",
    reload:"Refresh status", confirm:"Confirm link", code:"Eight-digit code from the bot", until:"Valid until",
    private:"Scan the QR code or open the chat on this device. Press Start. Enter the code from your private chat here. Keep the QR code, link and private code secret.",
    resume:"If you closed this panel without opening the chat, cancel the request and create a new one.",
    remove:"Unlink Telegram from this account? Chat drafts will be discarded. Saved entries will be kept.", cancelled:"Request cancelled.", revoked:"Chat unlinked.",
    invalid:"Incorrect or expired code. Check the bot message.", limit:"Too many attempts. Wait before trying again.",
    changed:"The connection changed. Select Refresh status.", error:"Unable to verify the connection. Select Refresh status.",
    signIn:"Sign in again to manage Telegram.",
    permissions:"Permissions for this workspace", access:"Allowed actions", alias:"Workspace alias",
    format:"Use 1–32 characters from a–z, digits, hyphens or underscores. The alias is unique and cannot be changed once saved.",
    methods:"Expenses and summaries together enable the payment breakdown. Shift only includes your own active entries today.",
    income:"Record income and visits", shift:"See my daily activity per account", expense:"Record expenses", report:"View summaries", save:"Save permissions", saved:"Permissions saved.",
    conflict:"The alias is in use or access changed. Refresh the status and check the alias.",
    scopeError:"Unable to verify permissions for this workspace. Select Refresh status.",
  },
};

const endpoint = "/api/v1/telegram/link";
const privateChat = /^https:\/\/t\.me\/[A-Za-z][A-Za-z0-9_]{1,28}[Bb][Oo][Tt]\?start=[a-f0-9]{64}$/;
function parseLink(data,action) {
  if (typeof data?.enabled!=="boolean" || !["unlinked","pending","linked"].includes(data.status)) throw Error();
  const {enabled,status,id,expiresAt,url} = data;
  if (status!=="unlinked" && (typeof id!=="string" || !/^[a-f0-9-]{36}$/.test(id))) throw Error();
  if (status==="pending" && !Number.isSafeInteger(expiresAt)) throw Error();
  if (action==="start" && (!enabled || status!=="pending" || typeof url!=="string" || !privateChat.test(url))) throw Error();
  if (action==="confirm" && status!=="linked" || action==="delete" && status!=="unlinked") throw Error();
  return {enabled,status,id,expiresAt,url:action==="start"?url:null};
}

export function createTelegramProfile(locale,onSessionChange) {
  const panel = document.getElementById("telegram-profile");
  const part = name => panel.querySelector('[data-tg="'+name+'"]');
  const status = panel.querySelector(":scope > [role=status]");
  const steps = panel.querySelector(".telegram-steps");
  const qr = document.createElement("canvas");
  qr.className = "telegram-qr";
  qr.setAttribute("role","img");
  part("chat").after(qr);
  function drawLink(url) {
    qr.hidden = !url;
    qr.width = qr.height = 0;
    if (!url) return;
    qr.setAttribute("aria-label",locale()==="es" ? "Escanea con tu teléfono para abrir el bot privado" : "Scan with your phone to open the private bot");
    const image = qrcode(0,"M");
    image.addData(url);
    image.make();
    const n = image.getModuleCount();
    qr.width = qr.height = (n+8)*4;
    const ctx = qr.getContext("2d");
    if (!ctx) { qr.hidden=true; return; }
    ctx.fillStyle="#fff";
    ctx.fillRect(0,0,qr.width,qr.height);
    ctx.fillStyle="#000";
    for(let y=0;y<n;y++) for(let x=0;x<n;x++)
      if(image.isDark(y,x)) ctx.fillRect((x+4)*4,(y+4)*4,4,4);
  }
  const expiry = document.getElementById("telegram-expiry");
  const form = steps.querySelector("form"), code = form.elements.code;
  const permissions = createPermissions(panel,locale);
  let book;
  function updateScope() {
    permissions.reset();
    if (book && !request && active() && link?.enabled && link.status==="linked") {
      void permissions.load(book,link.id);
    }
  }
  let link, message, timer, request, reconnectRequested=false;

  function render() {
    const w = copy[locale()];
    for (const node of panel.querySelectorAll("[data-tg]")) node.textContent = w[node.dataset.tg];
    const pending = link?.status==="pending";
    const linked = link?.status==="linked";
    status.textContent = w[message ?? link?.status] ?? "";
    part("disabled").hidden = link?.enabled!==false;
    part("start").hidden = !link?.enabled || link.status!=="unlinked";
    part("cancel").hidden = !pending;
    part("revoke").hidden = !linked;
    steps.hidden = !pending || !link.enabled;
    part("chat").hidden = !link?.url;
    drawLink(steps.hidden ? null : link.url);
    part("resume").hidden = !!link?.url;
    expiry.textContent = steps.hidden ? "" : w.until+" "+new Intl.DateTimeFormat(locale(),{
      dateStyle:"medium",timeStyle:"medium",
    }).format(link.expiresAt);
    for (const control of panel.querySelectorAll(".telegram-steps input,.telegram-steps button,.telegram-actions button")) {
      control.disabled = !!request;
    }
    permissions.render();
  }

  // The one-time URL is held in memory only. Do not put it in an anchor, storage, diagnostics or page history.
  function clear() {
    reconnectRequested=false;
    clearTimeout(timer);
    drawLink(null);
    permissions.reset();
    request?.abort();
    link = message = request = undefined;
    code.value = "";
  }
  function expire() {
    clear();
    message = "expired";
    render();
  }
  function reset() {
    clear();
    panel.open = false;
    render();
  }
  const active = () => panel.open && !panel.closest("[hidden]");
  async function run(action) {
    if (request || !active()) return;
    if (action==="start" && (!link?.enabled || link.status!=="unlinked")) return;
    if (action==="confirm") {
      if (!link?.enabled || link.status!=="pending" || !form.reportValidity()) return;
      if (Date.now()>=link.expiresAt) return expire();
    }
    if (action==="delete" && !link?.id) return;
    const revoke = link?.status==="linked";
    const options = {cache:"no-store",redirect:"error"};
    if (action!=="load") {
      options.method = action==="delete" ? "DELETE" : "POST";
      options.headers = {"Content-Type":"application/json"};
      options.body = JSON.stringify(action==="start" ? {language:locale()} :
        action==="confirm" ? {id:link.id,code:code.value} : {id:link.id});
    }
    code.value = "";
    permissions.reset();
    const current = new AbortController();
    request = current;
    message = action==="load" ? "loading" : "saving";
    render();
    try {
      const response = await apiFetch(endpoint+(action==="confirm"?"/confirm":""),
        {...options,signal:current.signal});
      if (current!==request || !active()) return;
      if (!response.ok) {
        if (response.status===422 && action==="confirm") {
          message = "invalid";
          return;
        }
        clearTimeout(timer);
        link = undefined;
        message = ({401:"signIn",409:"changed",429:"limit",503:"disabled"})[response.status] ?? "error";
        return;
      }
      const data = await response.json();
      if (current!==request || !active()) return;
      const previous = link;
      link = parseLink(data,action);
      clearTimeout(timer);
      message = action==="delete" ? (revoke?"revoked":"cancelled") : undefined;
      if (link.status==="pending") {
        if (link.enabled && previous?.id===link.id && action==="load") link.url = previous.url;
        const remaining = link.expiresAt-Date.now();
        if (remaining<=0) return expire();
        timer = setTimeout(expire,Math.min(remaining,300_000));
      }
    } catch {
      if (current!==request) return;
      clearTimeout(timer);
      link = undefined;
      message = "error";
    } finally {
      if (current===request) {
        request = undefined;
        render();
        updateScope();
        if (active() && action!=="load") {
          if (message==="invalid") code.focus();
          else if (action==="start" && link?.url) part("chat").focus();
          else status.focus();
        }
      }
    }
  }

  panel.addEventListener("toggle",async()=>{
    if (!active()) return reset();
    const reconnect = reconnectRequested;
    reconnectRequested=false;
    await run("load");
    if (reconnect && active() && link?.enabled && link.status==="unlinked") await run("start");
  });
  part("start").addEventListener("click",()=>run("start"));
  part("reload").addEventListener("click",()=>run("load"));
  part("cancel").addEventListener("click",()=>run("delete"));
  part("revoke").addEventListener("click",()=>{ if (confirm(copy[locale()].remove)) void run("delete"); });
  part("chat").addEventListener("click",()=>{
    if (!active() || !link?.url || request) return;
    if (Date.now()>=link.expiresAt) return expire();
    window.open(link.url,"_blank","noopener,noreferrer");
  });
  form.addEventListener("submit",event=>{
    event.preventDefault();
    void run("confirm");
  });
  window.addEventListener("pagehide",reset);
  // Only signal that a session changed, never send a user, token or chat identifier.
  let channel;
  try {
    channel = new BroadcastChannel("finansas.session");
    channel.onmessage = event=>{reset();if(event.data==="changed")onSessionChange?.();};
  } catch { /* Optional in privacy-restricted browsers. */ }
  return {
    render,reset,
    reconnect() {
      if (panel.closest("[hidden]") || panel.open) return;
      if(!openScreen(panel))return;
      reconnectRequested=true;
      panel.open=true;
      panel.querySelector("summary").focus();
      panel.scrollIntoView({block:"start"});
    },
    selectBook(next) { book = next; updateScope(); },
    sessionChanged() { reset(); channel?.postMessage("changed"); },
  };
}

// Each permission read is for one link and one workspace. Drop stale results on either change.
function createPermissions(panel,locale) {
  const space = panel.querySelector(".telegram-space");
  const name = space.querySelector("#telegram-space-name");
  const form = space.querySelector("form"), fields = form.elements;
  const status = space.querySelector("[role=status]");
  const allowedAlias = /^[a-z0-9_-]{1,32}$/;
  let scope,request,message;
  const methods = document.createElement("p");
  const examples = document.createElement("div");
  examples.className = "telegram-examples";
  examples.style.overflowWrap = "anywhere";
  form.querySelector("fieldset").append(methods,examples);
  function render() {
    status.textContent = copy[locale()][message] ?? "";
    methods.hidden = !scope || !["owner","administrator"].includes(scope.book.role);
    methods.textContent = methods.hidden ? "" : copy[locale()].methods;
    examples.replaceChildren();
    if (!scope?.alias || !(scope.expense || scope.report || scope.income || scope.shift)) return;
    const es = locale()==="es";
    const commands = es ? ["Hola","Ayuda"] : ["Hello","Help"];
    if (scope.expense) commands.push(es ? "Hice una compra" : "I made a purchase");
    if (scope.income) commands.push(es ? "Atendí a alguien" : "Record a visit",es ? "Hice una venta" : "I made a sale");
    if (scope.shift) commands.push(es ? "Mi turno" : "My shift",es?"Mi recepción de hoy":"My drawer today",es?"Guía de caja":"Drawer guide");
    if (scope.report) commands.push(es ? "¿Cuánto gasté esta semana?" : "How much did I spend this week?");
    if (scope.report && scope.income) commands.push(es?"Ingresos de hoy":"Today's income",es?"Registrados hoy":"Recorded today",
      es?"Después del resumen → Ver desglose":"After a summary → View breakdown");
    if (scope.report && scope.expense) commands.push(es ? "Ver métodos de pago" : "View payment methods",es?"¿En qué gastamos más este mes?":"Expenses by category this month");
    const label = document.createElement("strong");
    label.textContent = es ? "Prueba en tu chat privado según los permisos guardados" : "Try in your private chat with saved permissions";
    examples.append(label);
    for (const command of commands) {
      const line = document.createElement("code");
      line.style.display = "block";
      line.textContent = command;
      examples.append(line);
    }
  }
  function reset() {
    request?.abort();
    request = scope = message = undefined;
    space.hidden = form.hidden = true;
    form.reset();
    name.textContent = "";
    render();
  }

  async function load(book,linkId,change) {
    if (request) return;
    const current = new AbortController();
    request = current;
    space.hidden = false;
    form.querySelector("fieldset").disabled = true;
    name.textContent = [book.familyName,book.name,book.currency].filter(Boolean).join(" · ");
    message = change ? "saving" : "loading";
    render();
    const path = "/api/v1/books/"+encodeURIComponent(book.id)+"/telegram?"+new URLSearchParams({familyId:book.familyId});
    const options = {cache:"no-store",redirect:"error",signal:current.signal};
    try {
      if (change) {
        const saved = await apiFetch(path,{...options,method:"PUT",headers:{"Content-Type":"application/json"},
          body:JSON.stringify(change)});
        if (current!==request) return;
        if (saved.status===409) {
          message = "conflict";
          return;
        }
        if (!saved.ok) throw Error();
      }
      const response = await apiFetch(path,options);
      if (!response.ok) throw Error();
      const result = await response.json();
      if (current!==request) return;
      if (result.linkId!==linkId || result.role!==book.role ||
          !["owner","administrator","reader","cashier"].includes(result.role) ||
          !Number.isSafeInteger(result.revision) || result.revision<1 ||
          !(result.alias===null || typeof result.alias==="string" && allowedAlias.test(result.alias)) ||
          ![0,1].includes(result.expense) || ![0,1].includes(result.report)) throw Error();
      scope = {book,linkId,revision:result.revision,alias:result.alias};
      fields.alias.value = result.alias ?? "";
      fields.alias.readOnly = !!result.alias;
      for (const key of ["income","shift"]) {
        if (![0,1].includes(result[key] ?? 0)) throw Error();
        fields[key].disabled = book.role==="reader";
        scope[key] = fields[key].checked = !fields[key].disabled && result[key]===1;
      }
      fields.expense.disabled = book.role==="reader";
      fields.report.disabled = book.role==="cashier";
      fields.expense.checked = !fields.expense.disabled && result.expense===1;
      fields.report.checked = !fields.report.disabled && result.report===1;
      scope.expense = fields.expense.checked;
      scope.report = fields.report.checked;
      form.hidden = false;
      message = change ? "saved" : undefined;
    } catch {
      if (current!==request) return;
      scope = undefined;
      form.hidden = true;
      message = "scopeError";
    } finally {
      if (current===request) {
        request = undefined;
        form.querySelector("fieldset").disabled = !scope;
        render();
      }
    }
  }

  form.addEventListener("submit",event=>{
    event.preventDefault();
    if (!scope || request || !panel.open || panel.closest("[hidden]")) return;
    const {book,linkId,revision} = scope;
    const alias = scope.alias ?? fields.alias.value;
    if (!allowedAlias.test(alias)) return;
    void load(book,linkId,{alias,linkId,revision,
      income:book.role!=="reader" && fields.income.checked,shift:book.role!=="reader" && fields.shift.checked,
      expense:book.role!=="reader" && fields.expense.checked,
      report:book.role!=="cashier" && fields.report.checked});
  });
  return {reset,load,render};
}
