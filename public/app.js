const messages = {
  es: {
    label: "Idioma",
    title: "Finanzas del hogar y de tus proyectos",
    description: "Versión de desarrollo. Usa únicamente tu cuenta de pruebas.",
    check: "Comprobar conexión",
    accessTitle: "Iniciar sesión",
    username: "Usuario",
    password: "Contraseña",
    code: "Código del autenticador",
    trust: "Confiar en este dispositivo durante seis meses",
    login: "Entrar",
    logout: "Cerrar sesión",
    workspaceTitle: "Tus espacios",
    totpRequired: "Ingresa el código del autenticador.",
    invalidCredentials: "No se pudo verificar el acceso.",
    rateLimit: "Demasiados intentos. Espera antes de volver a probar.",
    accessError: "El servicio de acceso no está disponible.",
    booksError: "No se pudieron cargar tus espacios.",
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
    username: "Username",
    password: "Password",
    code: "Authenticator code",
    trust: "Trust this device for six months",
    login: "Sign in",
    logout: "Sign out",
    workspaceTitle: "Your spaces",
    totpRequired: "Enter the code from your authenticator.",
    invalidCredentials: "Could not verify access.",
    rateLimit: "Too many attempts. Wait before trying again.",
    accessError: "Sign-in service is unavailable.",
    booksError: "Could not load your spaces.",
    pending: "Checking connection…",
    ready: "Service available",
    unavailable: "Could not verify the service.",
  },
};

const locale = document.querySelector("#locale");
const retry = document.querySelector("#retry");
const status = document.querySelector("#status");
let state = "pending";
let accessMessage;
const access = document.querySelector("#access");
const workspace = document.querySelector("#workspace");
const login = document.querySelector("#login");
const logout = document.querySelector("#logout-button");
const books = document.querySelector("#books");

const labels = {
  "access-title": "accessTitle",
  "username-label": "username",
  "password-label": "password",
  "code-label": "code",
  "trust-label": "trust",
  "login-button": "login",
  "logout-button": "logout",
  "workspace-title": "workspaceTitle",
};

function render() {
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
}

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


function showSignedOut() {
  access.hidden = false;
  workspace.hidden = true;
  books.replaceChildren();
}

async function showWorkspace() {
  access.hidden = true;
  workspace.hidden = false;
  books.replaceChildren();
  try {
    const response = await fetch("/api/v1/books");
    if (!response.ok) throw new Error();
    const { books: data } = await response.json();
    for (const book of data) {
      const item = document.createElement("li");
      item.textContent = book.name + " · " + book.currency;
      books.append(item);
    }
  } catch {
    accessMessage = "booksError";
  }
}

async function refreshSession() {
  try {
    const response = await fetch("/api/v1/auth/me");
    if (response.ok) await showWorkspace();
    else showSignedOut();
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
      }),
    });
    if (response.ok) {
      login.reset();
      await showWorkspace();
    } else {
      const { code } = await response.json();
      accessMessage = {
        TOTP_REQUIRED: "totpRequired", INVALID_CREDENTIALS: "invalidCredentials", RATE_LIMIT: "rateLimit",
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
  accessMessage = undefined;
  try {
    const response = await fetch("/api/v1/auth/logout", { method: "POST" });
    if (!response.ok) throw new Error();
    showSignedOut();
  } catch {
    accessMessage = "accessError";
  } finally {
    logout.disabled = false;
    render();
  }
});

refreshSession();
