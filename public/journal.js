const copy = {
  es: {
    "book-label": "Espacio", "journal-title": "Diario de los últimos 30 días",
    "income-label": "Ingresos del período", "expense-label": "Egresos del período",
    "kind-label": "Movimiento", "cash-label": "Cuenta", "category-label": "Rubro",
    "amount-label": "Importe", "date-label": "Fecha efectiva", "reason-label": "Motivo del registro tardío",
    "note-label": "Nota", "entry-button": "Registrar", "more-entries": "Ver más movimientos",
    "notice-title": "Avisos del diario", lateRecord: "Registro tardío del",
    "cashier-title": "Caja", income: "Ingreso", expense: "Egreso", ready: "Movimiento guardado.",
    invalid: "Revisa el importe, la cuenta y el rubro.", late: "Indica por qué el registro es tardío.",
    error: "No se pudo completar la operación. Puedes volver a intentar.",
    empty: "Este espacio todavía no tiene cuentas y rubros para registrar.",
  },
  en: {
    "book-label": "Workspace", "journal-title": "Journal for the last 30 days",
    "income-label": "Income for the period", "expense-label": "Expenses for the period",
    "kind-label": "Transaction", "cash-label": "Account", "category-label": "Category",
    "amount-label": "Amount", "date-label": "Effective date", "reason-label": "Reason for late entry",
    "note-label": "Note", "entry-button": "Save transaction", "more-entries": "Show more transactions",
    "notice-title": "Journal notices", lateRecord: "Late entry dated",
    "cashier-title": "Cash desk", income: "Income", expense: "Expense", ready: "Transaction saved.",
    invalid: "Review the amount, account and category.", late: "Enter the reason for the late entry.",
    error: "The request could not be completed. You can try again.",
    empty: "This workspace has no accounts and categories for recording transactions.",
  },
};

function dayInZone(zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en", { timeZone: zone, year: "numeric",
    month: "2-digit", day: "2-digit" }).formatToParts(new Date()).map(part => [part.type, part.value]));
  return parts.year + "-" + parts.month + "-" + parts.day;
}

function selectItems(select, items) {
  select.replaceChildren(...items.map(item => new Option(item.name, item.id)));
}

function minorDigits(currency) {
  return new Intl.NumberFormat("en", { style: "currency", currency }).resolvedOptions().maximumFractionDigits;
}

function parseAmount(text, currency) {
  const match = /^(\d+)(?:[.,](\d+))?$/.exec(text.trim());
  if (!match) return null;
  const digits = minorDigits(currency);
  if ((match[2]?.length ?? 0) > digits) return null;
  const amount = BigInt(match[1] + (match[2] ?? "").padEnd(digits, "0"));
  return amount > 0n && amount <= 1_000_000_000_000n ? String(amount) : null;
}

function formatAmount(minor, locale, currency) {
  const scale = 10n ** BigInt(minorDigits(currency));
  const value = BigInt(minor);
  const fraction = (value % scale).toString().padStart(minorDigits(currency), "0");
  return new Intl.NumberFormat(locale, { style: "currency", currency, currencyDisplay: "code" })
    .formatToParts(value / scale)
    .map(part => part.type === "fraction" ? fraction : part.value)
    .join("");
}

export function createJournal(locale) {
  const pane = document.querySelector("#journal");
  const form = document.querySelector("#entry");
  const fields = form.elements;
  const more = document.querySelector("#more-entries");
  let book;
  let accounts = [];
  let entries = [];
  let notices = [];
  let totals;
  let message;
  let pending;
  let next;
  let submitting = false;
  let filter;

  function route(resource, extra = {}) {
    return "/api/v1/books/" + encodeURIComponent(book.id) + "/" + resource + "?" +
      new URLSearchParams({ familyId: book.familyId, ...extra });
  }

  async function get(resource, extra) {
    const response = await fetch(route(resource, extra));
    if (!response.ok) throw new Error();
    return response.json();
  }

  function render() {
    const words = copy[locale()];
    for (const [id, label] of Object.entries(words)) {
      const element = document.getElementById(id);
      if (element) element.textContent = label;
    }
    fields.kind.options[0].textContent = words.expense;
    fields.kind.options[1].textContent = words.income;
    pane.hidden = !book;
    const cashier = book?.role === "cashier";
    document.querySelector(".totals").hidden = cashier;
    document.querySelector("#journal-title").textContent = cashier ? words["cashier-title"] : words["journal-title"];
    document.querySelector("#entry-status").textContent = message ? words[message] : "";
    const display = value => book && value != null ? formatAmount(value, locale(), book.currency) : "";
    document.querySelector("#income-total").textContent = display(totals?.incomeMinor);
    document.querySelector("#expense-total").textContent = display(totals?.expenseMinor);
    document.querySelector("#entries").replaceChildren(...entries.map(entry => {
      const element = document.createElement("li");
      element.textContent = [entry.effectiveDate, words[entry.kind], display(entry.amountMinor), entry.note, entry.lateReason]
        .filter(Boolean).join(" · ");
      return element;
    }));
    document.querySelector("#notice-panel").hidden = !notices.length;
    document.querySelector("#notices").replaceChildren(...notices.map(notice => {
      const element = document.createElement("li");
      element.textContent = words.lateRecord + " " + notice.effectiveDate;
      return element;
    }));
    more.hidden = !next;
    form.hidden = book?.role === "reader" || !accounts.some(account => account.kind === "cash") ||
      !accounts.some(account => account.kind === "income" || account.kind === "expense");
  }

  function fillCategories() {
    selectItems(fields.category, accounts.filter(account => account.kind === fields.kind.value));
  }

  async function refresh(opened, append = false) {
    if (opened?.role === "cashier") return;
    const cursor = append ? next : null;
    if (append && !cursor) return;
    more.disabled = true;
    try {
      const [summary, list, feed] = await Promise.all([
        get("summary", filter),
        get("entries", cursor ? { ...filter, after: cursor } : filter),
        ["owner", "administrator"].includes(opened.role) && !append ? get("notifications") : null,
      ]);
      if (opened !== book) return;
      totals = summary;
      if (feed) notices = feed.notifications;
      entries = append ? [...entries, ...list.entries] : list.entries;
      next = list.nextCursor;
    } finally {
      more.disabled = false;
    }
  }

  async function open(opened) {
    book = opened;
    message = undefined;
    pending = undefined;
    next = undefined;
    totals = undefined;
    accounts = [];
    entries = [];
    notices = [];
    form.reset();
    render();
    if (!book) return;
    const to = dayInZone(book.timeZone);
    const from = new Date(Date.parse(to) - 29 * 86_400_000).toISOString().slice(0, 10);
    filter = { from, to };
    fields.date.value = to;
    try {
      const data = await get("accounts");
      if (opened !== book) return;
      accounts = data.accounts;
      selectItems(fields.cash, accounts.filter(account => account.kind === "cash"));
      fillCategories();
      await refresh(opened);
      if (opened === book && !accounts.length) message = "empty";
    } catch {
      if (opened === book) message = "error";
    }
    render();
  }

  fields.kind.addEventListener("change", fillCategories);
  more.addEventListener("click", async () => {
    const opened = book;
    try {
      await refresh(opened, true);
    } catch {
      if (opened === book) message = "error";
    }
    render();
  });

  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!book || submitting) return;
    const opened = book;
    const amountMinor = parseAmount(fields.amount.value, book.currency);
    if (!amountMinor || !fields.cash.value || !fields.category.value) {
      message = "invalid";
      render();
      return;
    }
    const payload = JSON.stringify({
      kind: fields.kind.value, effectiveDate: fields.date.value, currency: book.currency, amountMinor,
      cashAccountId: fields.cash.value, categoryAccountId: fields.category.value,
      note: fields.note.value, lateReason: fields.reason.value,
    });
    if (pending?.payload !== payload) pending = { payload, key: crypto.randomUUID() };
    submitting = true;
    const submit = document.querySelector("#entry-button");
    submit.disabled = true;
    try {
      const response = await fetch(route("entries"), { method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": pending.key }, body: payload });
      if (opened !== book) return;
      if (response.ok) {
        pending = undefined;
        fields.amount.value = "";
        fields.note.value = "";
        fields.reason.value = "";
        message = "ready";
        await refresh(opened);
      } else {
        const { code } = await response.json();
        message = code === "LATE_REASON_REQUIRED" ? "late" : "error";
      }
    } catch {
      if (opened === book) message = "error";
    } finally {
      submitting = false;
      submit.disabled = false;
      render();
    }
  });

  return { open, render };
}
