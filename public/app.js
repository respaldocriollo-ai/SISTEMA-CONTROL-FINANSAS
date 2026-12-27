import {protectInvitation} from "./invitation-session.js";
import {createFamilyMembers} from "./family-members.js";
import {pendingInvitations} from "./pending-invitations.js";
import {createPlatform} from "./platform.js";
import {createTelegramProfile} from "./telegram-profile.js";
import { apiFetch as fetch, showDiagnostics, clearDiagnostics } from "./diagnostic-log.js";
import {createFamilyPanel} from "./family.js";
import {createCashierAccess} from "./cashier-access.js";
import {readWorkspace,observeAccess} from "./resume-access.js";
import {loadAccountPages} from "./book-pages.js";
import { createNavigation } from "./navigation.js";
import { createHelp } from "./help.js";
import { createConsolidation } from "./consolidation.js";
import { createManagement } from "./management.js";
import { createActivation } from "./activation.js";
import { createJournal } from "./journal.js";

const messages = {
  es: {
    label: "Idioma",
    title: "Finanzas del hogar y de tus proyectos",
    description: "Versión de desarrollo. Usa únicamente tu cuenta de pruebas.",
    check: "Comprobar conexión",
    accessTitle: "Iniciar sesión",
    recover: "Recuperar acceso",
    inviteTitle: "Invitar a una persona", inviteRole: "Permiso", inviteReader: "Lectura de toda la familia",
    inviteKinds: {cash:"Caja",income:"Ingreso",expense:"Egreso"},
    inviteInstructions: "Acceso solo a las cajas y rubros marcados de este proyecto. Elige al menos una caja y un rubro, hasta 20 opciones.",
    inviteFamilyWarning: "Este permiso incluye el hogar y los proyectos familiares. Para personal de caja, abre el proyecto y elige Caja de este proyecto.",
    inviteLoading: "Cargando cajas y rubros…", inviteMissing: "Crea al menos una caja y un rubro activo en Cuentas y rubros.",
    inviteAdmin: "Administración de toda la familia", inviteCashier: "Caja de este proyecto",
    inviteAccounts: "Selecciona las cajas y los rubros permitidos", inviteButton: "Generar enlace de cinco días hábiles",
    inviteLink: "Copia el enlace de invitación", inviteError: "No se pudo generar la invitación.",
    username: "Usuario",
    password: "Contraseña",
    code: "Código del autenticador",
    deviceName: "Nombre del dispositivo de confianza",
    deviceNameRequired: "Ponle un nombre al dispositivo para marcarlo como de confianza.",
    revoked: "Este dispositivo está bloqueado. Usa otro dispositivo o pide un enlace de reemplazo.",
    trust: "Confiar en este dispositivo durante seis meses",
    login: "Entrar",
    logout: "Cerrar sesión",
    workspaceTitle: "Tus espacios",
    installTitle: "Instalar acceso rápido",
    installWelcome: "Tu cuenta ya está lista. Guarda el acceso de Finansas para volver a entrar.",
    stableLogin: "Página de ingreso de Finansas",
    installHelp: "Instala este acceso en tu dispositivo. Los datos financieros requieren conexión y no se guardan sin conexión.",
    installButton: "Instalar aplicación",
    installAccepted: "Solicitud aceptada. Busca el icono de Finansas en tu dispositivo.", installDismissed: "Instalación cancelada.", installDone: "Esta aplicación ya está instalada.",
    totpRequired: "Ingresa el código del autenticador.",
    invalidCredentials: "No se pudo verificar el acceso.",
    rateLimit: "Demasiados intentos. Espera antes de volver a probar.",
    accessError: "El servicio de acceso no está disponible.",
    retryBooks:"Volver a cargar espacios", booksError: "No se pudieron cargar tus espacios.",
    pending: "Comprobando conexión…",
    ready: "Servicio disponible",
    unavailable: "No se pudo comprobar el servicio.",
  },
  en: {
    label: "Language",
    title: "Finances for your household and projects",
    description: "Development version. Use your test account only.",
    check: "Check connection",
    accessTitle: "Sign in",
    recover: "Recover access",
    inviteTitle: "Invite a person", inviteRole: "Permission", inviteReader: "Family-wide read access",
    inviteKinds: {cash:"Cash account",income:"Income",expense:"Expense"},
    inviteInstructions: "Access only to the selected accounts and categories in this project. Select at least one cash account and one category, up to 20 choices.",
    inviteFamilyWarning: "This includes the household and family projects. For cashiers, open the project and choose Cash desk for this project.",
    inviteLoading: "Loading accounts and categories…", inviteMissing: "Create at least one active cash account and category in Accounts and categories.",
    inviteAdmin: "Family-wide administration", inviteCashier: "Cash desk for this project",
    inviteAccounts: "Select the permitted cash accounts and categories", inviteButton: "Generate five-business-day link",
    inviteLink: "Copy the invitation link", inviteError: "Could not generate the invitation.",
    username: "Username",
    password: "Password",
    code: "Authenticator code",
    deviceName: "Trusted device name",
    deviceNameRequired: "Enter a device name before marking it as trusted.",
    revoked: "This device is blocked. Use a different device or ask for a replacement link.",
    trust: "Trust this device for six months",
    login: "Sign in",
    logout: "Sign out",
    workspaceTitle: "Your spaces",
    installTitle: "Install quick access",
    installWelcome: "Your account is ready. Save the Finansas shortcut to sign in again.",
    stableLogin: "Finansas sign-in page",
    installHelp: "Install this shortcut on your device. Financial data requires a connection and is not stored offline.",
    installButton: "Install app",
    installAccepted: "Request accepted. Look for the Finansas icon on your device.", installDismissed: "Installation cancelled.", installDone: "This app is already installed.",
    totpRequired: "Enter the code from your authenticator.",
    invalidCredentials: "Could not verify access.",
    rateLimit: "Too many attempts. Wait before trying again.",
    accessError: "Sign-in service is unavailable.",
    retryBooks:"Reload spaces", booksError: "Could not load your spaces.",
    pending: "Checking connection…",
    ready: "Service available",
    unavailable: "Could not verify the service.",
  },
};

const locale = document.querySelector("#locale");
const platformPanel=createPlatform(()=>locale.value);
const renderNavigation = createNavigation();
const telegramProfile = createTelegramProfile(()=>locale.value,()=>recheckSession());
const retry = document.querySelector("#retry");
const status = document.querySelector("#status");
let state = "pending";
let accessMessage;
const access = document.querySelector("#access");
const activation = createActivation({
  locale: () => locale.value,
  enter: completedMode => {
    return refreshSession(completedMode === "invitation" || completedMode === "household");
  },
  back: async mode => {
    if(mode==="invitation" || mode==="household") await refreshSession();
    else showSignedOut();
    if(!access.hidden) login.elements.username.focus();
  },
  hide: () => {
    telegramProfile.reset();
    access.hidden = true;
    workspace.hidden = true;
  },
});
const workspace = document.querySelector("#workspace");
const installPanel = document.querySelector("#install-panel");
const welcome = document.querySelector("#install-welcome");
const installButton = document.querySelector("#install-button");
const installStatus = document.querySelector("#install-status");
let pendingInstallPrompt;
let installMessage;
const login = document.querySelector("#login");
function syncTrustedName() {
  const trust = login.elements.trust.checked;
  document.querySelector("#trusted-name").hidden = !trust;
  login.elements.deviceName.disabled = !trust;
  login.elements.deviceName.required = trust;
}
login.elements.trust.addEventListener("change", syncTrustedName);
window.addEventListener("pageshow", syncTrustedName);
syncTrustedName();
const logout = document.querySelector("#logout-button");
const books = document.querySelector("#books");
let availableBooks = [];
let selectedBook;
let inviteError, inviteVersion = 0, inviteBusy = false;
const invitePanel = document.querySelector("#invite-panel");
const inviteForm = document.querySelector("#invite-form");
const inviteLink = document.querySelector("#invite-link");
const inviteLinkRow = document.querySelector("#invite-link-row");
const inviteScope = document.querySelector("#invite-account-scope");
const inviteAccounts = document.querySelector("#invite-accounts");
const pendingLinks=pendingInvitations(()=>locale.value,clearInviteLink);
const familyMembers=createFamilyMembers(()=>locale.value,id=>{
  pendingLinks.reset(id);
  document.querySelector("#family-devices").open=false;
});
const inviteInstructions = document.createElement("p");
inviteInstructions.id = "invite-instructions";
inviteForm.elements.role.setAttribute("aria-describedby", inviteInstructions.id);
inviteScope.before(inviteInstructions);
const consolidation = createConsolidation(() => locale.value);
const familyPanel=createFamilyPanel(()=>locale.value,book=>showWorkspace(bookKey(book)));
const cashierAccess = createCashierAccess(() => locale.value);
const help = createHelp(() => locale.value);
const journal = createJournal(() => locale.value);
const management = createManagement({
  locale: () => locale.value,
  refresh: book => showWorkspace(bookKey(book)),
});
function selectBook(book) {
  selectedBook = book;
  renderNavigation.selectBook(book);
  telegramProfile.selectBook(book);
  help.open(book);
  cashierAccess.open(book);
  familyPanel.open(book);
  familyMembers.open(book);
  consolidation.open(book);
  const canInviteStaff = book?.kind === "project" && ["owner", "administrator"].includes(book.role);
  invitePanel.hidden = book?.role !== "owner" && !canInviteStaff;
  pendingLinks.reset(invitePanel.hidden?null:book.familyId);
  inviteForm.reset();
  for (const option of inviteForm.elements.role.options) {
    option.disabled = option.hidden = option.value === "cashier" ? !canInviteStaff : book?.role !== "owner";
  }
  inviteForm.elements.role.value = canInviteStaff ? "cashier" : "reader";
  resetInvitation();
  render();
  management.open(book);
  return journal.open(book);
}
const bookKey = book => book.familyId + ":" + book.id;
books.addEventListener("change", () => selectBook(availableBooks.find(book => bookKey(book) === books.value)));

const labels = {
  "access-title": "accessTitle",
  "show-recovery": "recover",
  "username-label": "username",
  "password-label": "password",
  "code-label": "code",
  "trust-label": "trust",
  "device-name-label": "deviceName",
  "login-button": "login",
  "retry-books":"retryBooks",
  "logout-button": "logout",
  "workspace-title": "workspaceTitle",
  "invite-title": "inviteTitle", "invite-role-label": "inviteRole",
  "invite-account-label": "inviteAccounts",
  "invite-button": "inviteButton", "invite-link-label": "inviteLink",
};

function render() {
  platformPanel.render();
  pendingLinks.render();
  familyMembers.render();
  renderNavigation(locale.value);
  telegramProfile.render();
  consolidation.render();
  help.render();
  showDiagnostics(locale.value);
  cashierAccess.render();
  familyPanel.render();
  const copy = messages[locale.value];
  document.documentElement.lang = locale.value;
  document.querySelector("#locale-label").textContent = copy.label;
  document.querySelector("#title").textContent = copy.title;
  document.querySelector("#description").textContent = copy.description;
  retry.textContent = copy.check;
  retry.disabled = state === "pending";
  status.textContent = copy[state];
  for (const [id, key] of Object.entries(labels)) document.getElementById(id).textContent = copy[key];
  document.querySelector("#access-status").textContent = accessMessage ? copy[accessMessage] : "";
  document.querySelector("#install-title").textContent = copy.installTitle;
  document.querySelector("#stable-login-link").textContent = copy.stableLogin;
  welcome.textContent = copy.installWelcome;
  document.querySelector("#install-help").textContent = installHelp(locale.value);
  installButton.textContent = copy.installButton;
  installStatus.textContent = installMessage ? copy[installMessage] : "";
  journal.render();
  activation.render();
  management.render();
  inviteForm.elements.role.options[0].textContent = copy.inviteReader;
  inviteForm.elements.role.options[1].textContent = copy.inviteAdmin;
  inviteForm.elements.role.options[2].textContent = copy.inviteCashier;
  inviteInstructions.textContent = inviteScope.hidden ? copy.inviteFamilyWarning : copy.inviteInstructions;
  document.querySelector("#invite-status").textContent = inviteError ? copy[inviteError] : "";
  for (const kind of inviteAccounts.querySelectorAll("[data-invite-kind]")) {
    kind.textContent = copy.inviteKinds[kind.dataset.inviteKind] + " · ";
  }
  updateInviteButton();
}

function installHelp(language) {
  if(window.matchMedia("(display-mode: standalone)").matches || navigator.standalone===true || installMessage==="installDone") {
    return language==="es" ? "Abre Finansas desde su icono. Necesitas conexión para consultar los datos." :
      "Open Finansas from its icon. You need a connection to view your data.";
  }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (ios) return language === "es"
    ? "En Safari, toca Compartir y elige Añadir a pantalla de inicio."
    : "In Safari, tap Share, then choose Add to Home Screen.";
  if (/android/i.test(navigator.userAgent)) return language === "es"
    ? "Abre el menú del navegador y elige Instalar aplicación o Añadir a pantalla de inicio."
    : "Open the browser menu and choose Install app or Add to Home screen.";
  if(/safari/i.test(navigator.userAgent) && !/chrome|chromium|edg/i.test(navigator.userAgent)) return language==="es"
    ? "En Safari para Mac, abre Archivo y elige Añadir al Dock si está disponible. También puedes guardar la página de ingreso en Favoritos."
    : "In Safari for Mac, choose File, then Add to Dock if available. You can also bookmark the sign-in page.";
  if(!/chrome|chromium|edg/i.test(navigator.userAgent)) return language==="es"
    ? "Si no aparece Instalar, guarda la página de ingreso en Marcadores para volver sin usar la invitación."
    : "If Install is unavailable, bookmark the sign-in page to return without using the invitation.";
  return language === "es"
    ? "En Chrome o Edge, usa el icono Instalar de la barra de direcciones o el menú del navegador."
    : "In Chrome or Edge, use the Install icon in the address bar or the browser menu.";
}

window.addEventListener("beforeinstallprompt", event => {
  event.preventDefault();
  pendingInstallPrompt = event;
  installButton.hidden = false;
});

window.addEventListener("appinstalled", () => {
  pendingInstallPrompt = undefined;
  installButton.hidden = true;
  installMessage = "installDone";
  render();
});

installButton.addEventListener("click", async () => {
  if (!pendingInstallPrompt) return;
  installButton.disabled = true;
  const prompt = pendingInstallPrompt;
  pendingInstallPrompt = undefined;
  try {
    await prompt.prompt();
    const choice = await prompt.userChoice;
    if (installMessage !== "installDone") installMessage = choice.outcome === "accepted" ? "installAccepted" : "installDismissed";
  } catch {
    installMessage = "installDismissed";
  } finally {
    installButton.hidden = true;
    installButton.disabled = false;
    render();
  }
});

async function checkConnection() {
  state = "pending";
  render();
  try {
    const response = await fetch("/api/v1/health", { cache: "no-store" });
    const data = await response.json();
    state = response.ok && data.status === "ok" ? "ready" : "unavailable";
  } catch {
    state = "unavailable";
  }
  render();
}

locale.addEventListener("change", render);
retry.addEventListener("click", checkConnection);
checkConnection();


let workspaceVersion = 0;
let accessView;
const recheckSession=observeAccess({
  locale:()=>locale.value,
  signedIn:()=>!workspace.hidden,
  current:()=>accessView,
});
const retryBooks = document.querySelector("#retry-books");
retryBooks.addEventListener("click",()=>showWorkspace());
function showSignedOut() {
  accessView=null;
  platformPanel.reset();
  telegramProfile.reset();
  clearDiagnostics();
  ++workspaceVersion;
  retryBooks.hidden = true;
  welcome.hidden = true;
  installPanel.open = false;
  access.hidden = false;
  workspace.hidden = true;
  books.replaceChildren();
  availableBooks = [];
  selectBook();
}

async function showWorkspace(selectedKey) {
  telegramProfile.selectBook();
  const version = ++workspaceVersion;
  retryBooks.hidden = true;
  accessMessage = undefined;
  books.disabled = true;
  access.hidden = true;
  workspace.hidden = false;
  books.replaceChildren();
  try {
    const {books:data,view} = await readWorkspace();
    if (version!==workspaceVersion) return;
    accessView=view;
    availableBooks = data;
    const groups = new Map();
    for (const book of data) {
      const item = document.createElement("option");
      item.value = bookKey(book);
      item.textContent = book.name + " · " + book.currency;
      if (!book.familyName) {
        books.append(item);
      } else {
        if (!groups.has(book.familyId)) {
          const group = document.createElement("optgroup");
          group.label = book.familyName;
          groups.set(book.familyId,group);
          books.append(group);
        }
        groups.get(book.familyId).append(item);
      }
    }
    const chosen = data.find(book => bookKey(book) === selectedKey) ?? data[0];
    if (chosen) books.value = bookKey(chosen);
    await selectBook(chosen);
  } catch {
    if (version!==workspaceVersion) return;
    availableBooks = [];
    books.replaceChildren();
    await selectBook();
    accessMessage = "booksError";
    retryBooks.hidden = false;
  } finally {
    if (version===workspaceVersion) {
      books.disabled = false;
      render();
    }
  }
}

async function refreshSession(offerInstall = false) {
  try {
    const response = await fetch("/api/v1/auth/me");
    if (response.ok) {
      await showWorkspace();
      platformPanel.open();
      const standalone = window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
      if (offerInstall && !standalone) {
        welcome.hidden = false;
        installPanel.open = true;
        installPanel.querySelector("summary").focus();
      }
    } else showSignedOut();
  } catch {
    showSignedOut();
    accessMessage = "accessError";
  }
  render();
}

login.addEventListener("submit", async event => {
  event.preventDefault();
  const submit = login.querySelector("button");
  const values = new FormData(login);
  submit.disabled = true;
  accessMessage = undefined;
  render();
  try {
    const response = await fetch("/api/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        username: values.get("username"),
        password: values.get("password"),
        code: values.get("code"),
        trust: values.has("trust"),
        deviceName: values.get("deviceName") ?? "",
      }),
    });
    if (response.ok) {
      login.reset();
      syncTrustedName();
      telegramProfile.sessionChanged();
      await showWorkspace();
      platformPanel.open();
    } else {
      const { code } = await response.json();
      accessMessage = {
        TOTP_REQUIRED: "totpRequired", INVALID_CREDENTIALS: "invalidCredentials", RATE_LIMIT: "rateLimit", DEVICE_REVOKED: "revoked", DEVICE_NAME_REQUIRED: "deviceNameRequired",
      }[code] ?? "accessError";
      if (code === "TOTP_REQUIRED") login.elements.code.focus();
    }
  } catch {
    accessMessage = "accessError";
  } finally {
    submit.disabled = false;
    render();
  }
});

logout.addEventListener("click", async () => {
  logout.disabled = true;
  telegramProfile.reset();
  accessMessage = undefined;
  try {
    const response = await fetch("/api/v1/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error();
    telegramProfile.sessionChanged();
    showSignedOut();
  } catch {
    accessMessage = "accessError";
  } finally {
    logout.disabled = false;
    render();
  }
});

function clearInviteLink() {
  pendingLinks.forget();
  inviteLinkRow.hidden = true;
  inviteLink.value = "";
}

function updateInviteButton() {
  const checked = [...inviteAccounts.querySelectorAll("input:checked")];
  const cash = checked.filter(input => input.dataset.kind === "cash").length;
  const invalid = !inviteScope.hidden && (!cash || cash === checked.length || checked.length > 20);
  inviteForm.querySelector("button").disabled = inviteBusy || invalid;
  inviteForm.elements.role.disabled = inviteScope.disabled = inviteBusy;
}

function resetInvitation() {
  ++inviteVersion;
  inviteBusy = false;
  inviteError = null;
  clearInviteLink();
  inviteAccounts.replaceChildren();
  inviteScope.hidden = inviteForm.elements.role.value !== "cashier";
  if (invitePanel.open) loadInviteAccounts();
}

async function loadInviteAccounts() {
  const book = selectedBook;
  if (!book || invitePanel.hidden || inviteScope.hidden || inviteAccounts.childElementCount || inviteError === "inviteLoading") return;
  const version = inviteVersion;
  inviteError = "inviteLoading";
  render();
  try {
    const path = "/api/v1/books/" + encodeURIComponent(book.id) + "/accounts?familyId=" + encodeURIComponent(book.familyId);
    const { accounts } = await loadAccountPages(path);
    if (version !== inviteVersion) return;
    const choices = accounts.filter(a => !a.archivedAt && ["cash", "income", "expense"].includes(a.kind));
    for (const account of choices) {
      const label = document.createElement("label");
      label.className = "checkbox";
      const checkbox = document.createElement("input");
      checkbox.type = "checkbox";
      checkbox.name = "accountIds";
      checkbox.value = account.id;
      checkbox.dataset.kind = account.kind;
      const kind = document.createElement("span");
      kind.dataset.inviteKind = account.kind;
      label.append(checkbox, kind, account.name);
      inviteAccounts.append(label);
    }
    inviteError = choices.some(a => a.kind === "cash") && choices.some(a => a.kind !== "cash") ? null : "inviteMissing";
  } catch {
    if (version !== inviteVersion) return;
    inviteError = "inviteError";
  }
  render();
}

invitePanel.addEventListener("toggle", () => {
  if (invitePanel.open) loadInviteAccounts();
});
inviteForm.elements.role.addEventListener("change", () => {
  resetInvitation();
  render();
});
inviteAccounts.addEventListener("change", () => {
  clearInviteLink();
  updateInviteButton();
});

inviteForm.addEventListener("submit", async event => {
  event.preventDefault();
  const book = selectedBook;
  const role = inviteForm.elements.role.value;
  if (!book || invitePanel.hidden || inviteForm.querySelector("button").disabled ||
      (book.role !== "owner" && !(book.role === "administrator" && book.kind === "project" && role === "cashier"))) return;
  const version = inviteVersion;
  const accountIds = new FormData(inviteForm).getAll("accountIds");
  inviteBusy = true;
  inviteError = null;
  clearInviteLink();
  render();
  try {
    const response = await fetch("/api/v1/invitations", { method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ familyId: book.familyId, role, bookId: book.id, accountIds }),
    });
    if (!response.ok) throw new Error();
    const { path, id, expiresAt } = await response.json();
    if (version !== inviteVersion) return;
    if (!/^\/#invitation=[a-f0-9]{64}$/.test(path) || !id || !Number.isSafeInteger(expiresAt)) throw new Error();
    inviteLink.value = new URL(path, location.origin).href;
    inviteLinkRow.hidden = false;
    pendingLinks.created(id,expiresAt);
    inviteLink.focus();
    inviteLink.select();
  } catch {
    if (version === inviteVersion) inviteError = "inviteError";
  } finally {
    if (version === inviteVersion) {
      inviteBusy = false;
      render();
    }
  }
});

document.querySelector("#show-recovery").addEventListener("click", () => activation.open("recovery"));
// Limit the lifetime of link tokens to activation and leave a clean install URL.
// Query parameters are never credentials. Never forward a malformed or ambiguous link.
function openAccessLink(){
  const fragment=new URLSearchParams(location.hash.slice(1));
  const kinds={"family-invitation":"household",invitation:"invitation","device-recovery":"replacement"};
  const candidates=[...fragment].filter(([key])=>Object.hasOwn(kinds,key));
  const query=new URLSearchParams(location.search);
  const inQuery=Object.keys(kinds).some(key=>query.has(key));
  if(!candidates.length && !inQuery) return refreshSession();
  history.replaceState(null,"","/");
  const [key,token]=candidates[0]??[];
  if(candidates.length===1 && !inQuery && /^[a-f0-9]{64}$/.test(token)){
    if(key!=="device-recovery")protectInvitation(()=>locale.value);
    return activation.open(kinds[key],token);
  }
  if(candidates.some(([key])=>key!=="device-recovery") || query.has("invitation") || query.has("family-invitation"))
    return activation.open("invitation");
  return refreshSession();
}
// Confirmation already replaced the shared cookie, even while the user
// is still writing down the backup codes. Wake the other tabs immediately.
const completed=document.querySelector("#activation-complete");
new MutationObserver(()=>{
  if(!completed.hidden)telegramProfile.sessionChanged();
}).observe(completed,{attributes:true,attributeFilter:["hidden"]});

// Navigating to another fragment of the same URL need not reload the app.
// Start a clean document so callbacks and credentials from the former
// workspace cannot survive the switch. The bootstrap strips the fragment.
window.addEventListener("hashchange",()=>{
  const keys=new URLSearchParams(location.hash.slice(1));
  if(["invitation","family-invitation","device-recovery"].some(key=>keys.has(key)))location.reload();
});
window.addEventListener("popstate",()=>{
  if(!location.hash && !document.querySelector("#activation").hidden)location.reload();
});
window.addEventListener("pageshow",event=>{
  if(event.persisted && !document.querySelector("#activation").hidden)location.reload();
});
openAccessLink();
