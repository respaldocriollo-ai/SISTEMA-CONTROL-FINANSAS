// Keep the journal's controls and validations as the single source of truth.
export function createCashierQuick(form, locale, parseAmount, formatAmount) {
  const fields = form.elements;
  const get = id => document.getElementById(id);
  const t = (es, en) => locale() === "es" ? es : en;
  const visit = get("attendance-record-row");
  const help = get("attendance-record-help");
  const kind = fields.kind.parentElement;
  const category = fields.category.parentElement;
  const amountLabel = fields.amount.parentElement;
  const categoryPosition = document.createComment("category");
  const amountPosition = document.createComment("amount");
  category.before(categoryPosition);
  amountLabel.before(amountPosition);
  const reason = fields.reason.parentElement;
  // Labels carry the full meaning, including when icons are unavailable.
  function icon(path) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const line = document.createElementNS(svg.namespaceURI, "path");
    line.setAttribute("d", path);
    svg.append(line);
    return svg;
  }
  const paidIcon = icon("M8 4H5v17h14V4h-3M9 3h6v4H9zM8 14l3 3 5-6");
  const quick = document.createElement("div");
  quick.id = "cashier-quick";
  quick.hidden = true;
  const header = document.createElement("div");
  const heading = document.createElement("strong");
  heading.id = "cashier-quick-title";
  header.append(heading);
  const actions = document.createElement("div");
  actions.setAttribute("role", "group");
  actions.setAttribute("aria-labelledby", heading.id);
  quick.append(header, actions);
  visit.before(quick);

  function button(parent, name, action, shape) {
    const el = document.createElement("button");
    el.type = "button";
    el.dataset.cashAction = name;
    el.addEventListener("click", action);
    if (shape) el.append(icon(shape), document.createElement("span"));
    parent.append(el);
    return el;
  }
  const closing = button(header, "close", () => {
    // Use normal navigation to collapse other mobile panels. Do not overwrite a draft close.
    const link = document.querySelector('#navigation [data-target="closure-panel"]');
    if (link) return link.click();
    const panel = get("closure-panel");
    panel.open = true;
    panel.querySelector("summary").focus();
  }, "M4 3h16v18H4zM8 7h8M8 12h2m4 0h2M8 16h2m4 0h2");
  const free = button(actions, "free", () => {
    document.dispatchEvent(new CustomEvent("open-free-visit", {detail:{accountId:fields.cash.value}}));
  }, "M3 8h18v4H3zM5 12v9h14v-9M12 8v13M12 8C3 10 4 0 9 4l3 4 3-4c5-4 6 6-3 4");
  function setMovement(next) {
    if (fields.kind.value === next) {
      fields.attendanceRecord.dispatchEvent(new Event("change", {bubbles:true}));
    } else {
      fields.kind.value = next;
      fields.kind.dispatchEvent(new Event("change", {bubbles:true}));
    }
  }
  const income = button(actions, "income", () => {
    fields.attendanceRecord.checked = false;
    setMovement("income");
  }, "M5 12h14M12 5v14");
  const expense = button(actions, "expense", () => setMovement("expense"), "M5 12h14");
  const split = document.createElement("p");
  split.id = "cashier-split";
  split.setAttribute("role", "status");
  split.hidden = true;
  get("second-payment").after(split);
  const another = button(form, "another", () => {
    fields.attendanceRecord.checked = true;
    setMovement("income");
    another.hidden = true;
    fields.cash.focus({preventScroll:true});
    form.scrollIntoView({block:"start"});
  });
  another.hidden = true;

  // Explicit reuse only. A price is private to this open project, account and activity.
  // Keep the last typed value so it also works with decimal commas and 0/3-decimal currencies.
  let book, last;
  const repeat = document.createElement("p");
  repeat.id = "cashier-repeat";
  repeat.setAttribute("role", "status");
  repeat.hidden = true;
  get("entry-button").before(repeat);
  const reuse = button(form, "reuse", () => {
    if (!sameActivity() || fields.amount.value) return;
    fields.amount.value = last.input;
    fields.amount.dispatchEvent(new Event("input", {bubbles:true}));
    fields.amount.focus();
  });
  reuse.hidden = true;
  function sameActivity() {
    return book && last && fields.attendanceRecord.checked &&
      fields.cash.value === last.account && fields.category.value === last.category &&
      fields.date.value === last.date;
  }
  function saved(data, input) {
    another.hidden = !book || !data.attendanceRecord;
    if (book && data.attendanceRecord) {
      last = {account:data.cashAccountId, category:data.categoryAccountId, date:data.effectiveDate,
        amount:data.amountMinor, input, at:Date.now()};
    }
  }
  function preview() {
    if (!book) return;
    reason.hidden = !fields.reason.value && fields.date.value === book.today;
    reuse.hidden = !sameActivity() || Boolean(fields.amount.value);
    reuse.textContent = reuse.hidden ? "" : t("Usar último importe de esta sesión", "Use last amount this session")
      + " · " + formatAmount(last.amount, locale(), book.currency);
    const amount = parseAmount(fields.amount.value, book.currency);
    repeat.hidden = !sameActivity() || amount !== last.amount || Date.now() - last.at > 90000;
    repeat.textContent = repeat.hidden ? "" :
      t("Acabas de registrar el mismo importe en esta caja y rubro. Comprueba que es otra atención.",
        "You just recorded this amount in this account and category. Make sure this is a new visit.");
    const second = parseAmount(fields.secondAmount.value, book.currency);
    split.hidden = !fields.mixed.checked;
    if (split.hidden) {
      split.textContent = "";
    } else if (!amount || !second) {
      split.textContent = t("Escribe el total y la parte del segundo pago. El primero se calcula solo.",
        "Enter the total and the second payment. The first is calculated automatically.");
    } else if (BigInt(second) >= BigInt(amount)) {
      split.textContent = t("El segundo pago debe ser menor que el total.", "The second payment must be less than the total.");
    } else if (fields.method.value === fields.secondMethod.value && fields.cash.value === fields.secondAccount.value) {
      split.textContent = t("Elige dos métodos distintos en esta caja.", "Choose different payment methods for the same account.");
    } else {
      const payment = (select, cents) => select.selectedOptions[0].textContent + " · " + formatAmount(cents, locale(), book.currency);
      split.textContent = payment(fields.method, BigInt(amount) - BigInt(second)) + "\n" + payment(fields.secondMethod, second);
    }
  }
  form.addEventListener("input", () => {
    another.hidden = true;
    preview();
  });
  function render(current, today) {
    const active = current?.role === "cashier" && !form.hidden;
    if (active !== Boolean(book)) {
      form.classList.toggle("cashier-entry", active);
      kind.hidden = active;
      quick.hidden = !active;
      if (active) {
        visit.prepend(paidIcon);
        actions.prepend(visit);
        help.after(category, amountLabel, reuse);
      } else {
        paidIcon.remove();
        help.before(visit);
        categoryPosition.after(category);
        amountPosition.after(amountLabel);
      }
    }
    if (!active) {
      book = last = null;
      split.hidden = another.hidden = reuse.hidden = repeat.hidden = true;
      split.textContent = reuse.textContent = repeat.textContent = "";
      reason.hidden = false;
      return;
    }
    book = {currency:current.currency, today};
    const canReceive = !fields.kind.querySelector('[value="income"]').disabled;
    const canSpend = !fields.kind.querySelector('[value="expense"]').disabled;
    const receiving = fields.kind.value === "income";
    const attending = fields.attendanceRecord.checked;
    get("cash-label").textContent = t("Caja o profesional", "Cash account or professional");
    heading.textContent = t("Registrar", "Record");
    closing.lastElementChild.textContent = t("Corte individual", "Individual close");
    visit.hidden = income.hidden = free.hidden = !canReceive;
    expense.hidden = !canSpend;
    get("attendance-record-label").textContent = t("Atención cobrada", "Paid visit");
    visit.classList.toggle("selected", attending);
    income.setAttribute("aria-pressed", String(receiving && !attending));
    expense.setAttribute("aria-pressed", String(!receiving));
    income.lastElementChild.textContent = t("Otro ingreso", "Other income");
    expense.lastElementChild.textContent = t("Egreso", "Expense");
    free.lastElementChild.textContent = t("Sin costo", "Free visit");
    help.hidden = !receiving;
    help.textContent = attending ?
      t("Una atención por registro, incluso con pago mixto. Omite nombres y datos clínicos.",
        "Record each visit once, even with split payments. Omit names and clinical details.") :
      t("Este ingreso no cuenta como atención.", "This income does not count as a visit.");
    get("mixed-label").textContent = t("Pago mixto", "Split payment");
    get("amount-label").textContent = t("Importe total", "Total amount") + " · " + current.currency;
    get("entry-button").textContent = attending ? t("Registrar atención", "Record visit") :
      receiving ? t("Registrar ingreso", "Record income") : t("Registrar egreso", "Record expense");
    if (!canReceive) another.hidden = true;
    another.textContent = t("Registrar otra atención", "Record another visit");
    preview();
  }
  return {render, preview, saved};
}
