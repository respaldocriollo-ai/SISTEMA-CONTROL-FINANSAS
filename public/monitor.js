const day = 86400000;

export function previousPeriod({from, to}) {
  const start = Date.parse(from);
  const end = Date.parse(to);
  const iso = time => new Date(time).toISOString().slice(0, 10);
  if (start - (end - start + day) < Date.parse("0001-01-01")) return null;
  return {from: iso(start - (end - start + day)), to: iso(start - day)};
}

export function validateSummary(result, range) {
  if (result?.from !== range.from || result.to !== range.to ||
      !Array.isArray(result.totals) || !result.totals.length) throw Error("INVALID_SUMMARY");
  const seen = new Set();
  for (const row of result.totals) {
    if (!row || typeof row.currency !== "string" || !/^[A-Z]{3}$/.test(row.currency) ||
        seen.has(row.currency) || !Number.isSafeInteger(row.bookCount) || row.bookCount < 1 ||
        ![row.incomeMinor, row.expenseMinor, row.netMinor].every(value =>
          typeof value === "string" && /^-?\d+$/.test(value)) ||
        BigInt(row.incomeMinor) - BigInt(row.expenseMinor) !== BigInt(row.netMinor)) {
      throw Error("INVALID_SUMMARY");
    }
    seen.add(row.currency);
  }
  const alerts = result.concentration ?? [];
  if (!Array.isArray(alerts)) throw Error("INVALID_SUMMARY");
  for (const item of alerts) {
    const total = result.totals.find(row => row.currency === item?.currency);
    if (!total || !seen.delete(item.currency) || total.bookCount < 2 ||
        typeof item.source !== "string" || typeof item.incomeMinor !== "string" ||
        !/^[1-9]\d*$/.test(item.incomeMinor) || BigInt(item.incomeMinor) > BigInt(total.incomeMinor) ||
        BigInt(item.incomeMinor) * 100n < BigInt(total.incomeMinor) * 80n) throw Error("INVALID_SUMMARY");
  }
  return result;
}

export function analyzeFlow(row, previous) {
  const income = BigInt(row.incomeMinor);
  const expense = BigInt(row.expenseMinor);
  const net = income - expense;
  const status = income < 0n || expense < 0n ? "adjustments"
    : income === 0n && expense === 0n ? "empty"
    : net < 0n ? "deficit" : net > 0n ? "surplus" : "balanced";
  const comparable = previous && previous.currency === row.currency &&
    previous.bookCount === row.bookCount && !["empty", "adjustments"].includes(status) &&
    BigInt(previous.incomeMinor) >= 0n && BigInt(previous.expenseMinor) >= 0n &&
    (BigInt(previous.incomeMinor) > 0n || BigInt(previous.expenseMinor) > 0n);
  return {status, net: String(net), expenseChange: comparable ? String(expense - BigInt(previous.expenseMinor)) : null};
}

const labels = {
  es: {
    source: "Concentración de ingresos", threshold: "Un solo espacio aporta al menos el 80 % del ingreso neto de reversos.",
    title: "Monitor financiero", compare: "Comparar con el período anterior", loading: "Comparando…",
    explanation: "El flujo neto es ingresos menos egresos del período. Un resultado negativo indica déficit. El flujo no indica cuánto dinero hay en caja.",
    deficit: "Déficit", surplus: "Excedente", balanced: "Ingresos y egresos iguales",
    adjustments: "Hay importes negativos. Revisa los reversos antes de interpretar el resultado.",
    empty: "Sin importes netos para evaluar.", previous: "Período anterior de igual duración",
    missing: "Historial insuficiente para comparar.", change: "Cambio en egresos", error: "No se pudo comparar. Vuelve a intentarlo.",
    before: "Egresos anteriores", now: "Egresos actuales",
  },
  en: {
    source: "Income concentration", threshold: "One space provides at least 80% of income after reversals.",
    title: "Financial monitor", compare: "Compare with previous period", loading: "Comparing…",
    explanation: "Net flow is income minus expenses for this period. A negative result indicates a deficit. Net flow is not your cash balance.",
    deficit: "Deficit", surplus: "Surplus", balanced: "Income equals expenses",
    adjustments: "Negative amounts found. Review reversals before interpreting this result.",
    empty: "No net amounts to evaluate.", previous: "Previous period of equal length",
    missing: "Insufficient history to compare.", change: "Change in expenses", error: "Could not compare. Try again.",
    before: "Previous expenses", now: "Current expenses",
  },
};

export function renderMonitor(panel, report, history, locale, money, compare) {
  panel.hidden = !report;
  panel.replaceChildren();
  if (!report) return;
  const words = labels[locale];
  const add = (parent, tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    parent.append(node);
    return node;
  };
  add(panel, "h3", words.title);
  add(panel, "p", words.explanation);
  const range = previousPeriod(report);
  if (range) add(panel, "p", words.previous + " · " + range.from + " – " + range.to);
  for (const row of report.totals) {
    const previous = history?.totals?.find(item => item.currency === row.currency);
    const {status, net, expenseChange} = analyzeFlow(row, previous);
    const card = add(panel, "article", "");
    card.dataset.flow = status;
    const amount = value => money(value, row.currency);
    add(card, "strong", row.currency + " · " + words[status]);
    add(card, "p", amount(row.incomeMinor) + " − (" + amount(row.expenseMinor) + ") = " + amount(net));
    const source = report.concentration?.find(item => item.currency === row.currency);
    if (source) {
      const tenths = (BigInt(source.incomeMinor) * 1000n + BigInt(row.incomeMinor) / 2n) / BigInt(row.incomeMinor);
      const share = new Intl.NumberFormat(locale, {style:"percent", maximumFractionDigits:1}).format(Number(tenths) / 1000);
      add(card, "strong", words.source + " · " + share);
      add(card, "p", source.source + " · " + amount(source.incomeMinor) + " / " + amount(row.incomeMinor));
      add(card, "p", words.threshold);
    }
    if (history?.totals) {
      if (expenseChange === null) add(card, "p", words.missing);
      else {
        add(card, "p", words.before + " · " + amount(previous.expenseMinor));
        add(card, "p", words.now + " · " + amount(row.expenseMinor));
        add(card, "strong", words.change + " · " + (BigInt(expenseChange) > 0n ? "+" : "") + amount(expenseChange));
      }
    }
  }
  if (history === "error") add(panel, "p", words.error);
  if (range && !history?.totals) {
    const button = add(panel, "button", history === "loading" ? words.loading : words.compare);
    button.type = "button";
    button.disabled = history === "loading";
    button.addEventListener("click", () => compare(range));
  }
}
