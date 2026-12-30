import {deskEvents} from "./desk-events.js";
import { apiFetch as fetch } from "./diagnostic-log.js";
const labels = {
  es: {
    title: "Atenciones por caja", account: "Caja", date: "Fecha", count: "Total de atenciones del día",
    detail: "Actividad general, sin datos de pacientes", reason: "Motivo de la corrección o del registro tardío",
    save: "Guardar conteo", loading: "Consultando caja…", empty: "Sin conteo para esta caja y fecha.",
    saved: "Conteo guardado.", error: "No se pudo completar la operación.",
    conflict: "El conteo cambió. Recargando la última versión.", required: "Escribe el motivo del cambio o del registro tardío.",
    future: "La fecha no puede ser futura.",
  },
  en: {
    title: "Visits by cash account", account: "Cash account", date: "Date", count: "Total visits for the day",
    detail: "General activity, without patient information", reason: "Reason for correction or late record",
    save: "Save count", loading: "Loading cash account…", empty: "No count for this account and date.",
    saved: "Count saved.", error: "Could not complete the request.",
    conflict: "The count changed. Reloading the latest version.", required: "Enter a reason for the change or late record.",
    future: "The date cannot be in the future.",
  },
};

export function createCashActivity(locale,onCountChanged=()=>{}) {
  const panel = document.querySelector("#cash-activity");
  const desk=deskEvents(panel,locale);
  const form = document.querySelector("#cash-activity-form");
  const fields = form.elements;
  const button = form.querySelector("button");
  const status = document.querySelector("#cash-activity-status");
  const history = document.querySelector("#cash-activity-history");
  const chosenAccount = document.createElement("p");
  chosenAccount.id = "cash-activity-chosen-account";
  chosenAccount.setAttribute("role", "status");
  chosenAccount.style.overflowWrap = "anywhere";
  fields.account.closest("label").after(chosenAccount);
  fields.account.setAttribute("aria-describedby", chosenAccount.id);
  let book;
  let generation = 0;
  let revision;
  let message;
  let saving = false;
  function render() {
    desk.render();
    const words = labels[locale()];
    const account = fields.account;
    if (account.options[0]?.value === "") account.options[0].text = locale() === "es" ? "Elige una caja" : "Choose a cash account";
    chosenAccount.hidden = panel.hidden || !account.value || account.options.length < 2;
    chosenAccount.textContent = chosenAccount.hidden ? "" : words.account + " · " + account.selectedOptions[0].text;

    panel.querySelector("summary").textContent = words.title;
    for (const label of form.querySelectorAll("[data-label]")) label.textContent = words[label.dataset.label];
    button.textContent = words.save;
    const editingDisabled = saving || revision === undefined;
    button.disabled = editingDisabled;
    for (const field of [fields.count, fields.detail, fields.reason]) field.disabled = editingDisabled;
    status.textContent = words[message] ?? "";
  }
  function path() {
    const query = new URLSearchParams({ familyId: book.familyId, accountId: fields.account.value, date: fields.day.value });
    return "/api/v1/books/" + encodeURIComponent(book.id) + "/cash-activity?" + query;
  }
  async function load(resultMessage) {
    const current = ++generation;
    revision = undefined;
    fields.count.value = fields.detail.value = fields.reason.value = "";
    history.replaceChildren();
    message = undefined;
    render();
    if (panel.hidden || !book || !fields.account.value || !fields.day.value) return;
    message = "loading";
    render();
    try {
      const response = await fetch(path());
      if (!response.ok) throw new Error();
      const { revisions } = await response.json();
      if (current !== generation) return;
      const latest = revisions[0];
      revision = latest?.revision ?? 0;
      fields.count.value = latest?.count ?? "";
      fields.detail.value = latest?.detail ?? "";
      history.replaceChildren(...revisions.map(item => {
        const row = document.createElement("li");
        row.textContent = [new Date(item.recordedAt).toLocaleString(locale()), item.count, item.detail, item.reason]
          .filter(value => value !== "").join(" · ");
        return row;
      }));
      message = resultMessage ?? (latest ? undefined : "empty");
    } catch {
      if (current === generation) message = "error";
    }
    render();
  }
  fields.account.addEventListener("change", () => void load());
  fields.day.addEventListener("change", () => void load());
  panel.addEventListener("toggle", () => { if (panel.open && revision === undefined && message !== "loading") void load(); });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!book || saving || revision === undefined) return;
    const current = generation;
    saving = true;
    render();
    try {
      const response = await fetch(path(), {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ revision, count: fields.count.valueAsNumber, detail: fields.detail.value, reason: fields.reason.value }),
      });
      if (current !== generation) return;
      if (response.ok || response.status === 409) {
        onCountChanged();
        await load(response.ok ? "saved" : "conflict");
      }
      else {
        const { code } = await response.json();
        message = ({ LATE_REASON_REQUIRED: "required", FUTURE_ENTRY: "future" })[code] ?? "error";
      }
    } catch {
      if (current === generation) message = "error";
    } finally {
      saving = false;
      render();
      if (current === generation && message === "required") fields.reason.focus();
    }
  });
  function open(nextBook, accounts = [], date = "", all = []) {
    ++generation;
    book = nextBook;
    revision = undefined;
    message = undefined;
    history.replaceChildren();
    form.reset();
    fields.account.replaceChildren(...accounts.map(account => new Option(account.name, account.id)));
    if (book?.role === "cashier" && accounts.length > 1) {
      fields.account.prepend(new Option("", "", true, true));
    }
    fields.day.value = date;
    panel.open = false;
    panel.hidden = !accounts.length || !["owner", "administrator", "cashier"].includes(book?.role);
    desk.open(book,accounts,date,all);
    render();
  }
  return { open, render };
}
