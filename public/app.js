const messages = {
  es: {
    label: "Idioma",
    title: "Finanzas del hogar y de tus proyectos",
    description: "Versión de desarrollo. El acceso a cuentas y registros aún está en preparación.",
    check: "Comprobar conexión",
    pending: "Comprobando conexión…",
    ready: "Servicio disponible",
    unavailable: "No se pudo comprobar el servicio.",
  },
  en: {
    label: "Language",
    title: "Finances for your household and projects",
    description: "Development version. Access to accounts and records is in preparation.",
    check: "Check connection",
    pending: "Checking connection…",
    ready: "Service available",
    unavailable: "Could not verify the service.",
  },
};

const locale = document.querySelector("#locale");
const retry = document.querySelector("#retry");
const status = document.querySelector("#status");
let state = "pending";

function render() {
  const copy = messages[locale.value];
  document.documentElement.lang = locale.value;
  document.querySelector("#locale-label").textContent = copy.label;
  document.querySelector("#title").textContent = copy.title;
  document.querySelector("#description").textContent = copy.description;
  retry.textContent = copy.check;
  retry.disabled = state === "pending";
  status.textContent = copy[state];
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
