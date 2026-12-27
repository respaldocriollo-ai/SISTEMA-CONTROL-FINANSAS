// The category summary and its detail are read separately. Require agreement
// before exporting, including when a transaction arrives between the two reads.
export function validateProjectReport(report, {from, to, currency}) {
  const invalid = () => { throw Error("INVALID_PROJECT_REPORT"); };
  if (report?.from !== from || report.to !== to || report.currency !== currency ||
      !Array.isArray(report.categories) || !Array.isArray(report.transactions)) invalid();
  const ids = new Set();
  const totals = {income: 0n, expense: 0n};
  const byCategory = new Map();
  let count = 0;
  for (const category of report.categories) {
    const income = BigInt(category.incomeMinor);
    const expense = BigInt(category.expenseMinor);
    if (income - expense !== BigInt(category.netMinor)) invalid();
    totals.income += income;
    totals.expense += expense;
    const group = byCategory.get(category.name) ?? {income:0n, expense:0n, count:0};
    group.income += income;
    group.expense += expense;
    group.count += Number(category.entryCount);
    byCategory.set(category.name, group);
    count += Number(category.entryCount);
  }
  if (count !== report.transactions.length || totals.income !== BigInt(report.incomeMinor) ||
      totals.expense !== BigInt(report.expenseMinor) || totals.income - totals.expense !== BigInt(report.netMinor)) invalid();
  for (const row of report.transactions) {
    const group = byCategory.get(row.categoryName);
    if (!group || !Number.isSafeInteger(group.count) || group.count <= 0 ||
        typeof row.effectiveDate !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(row.effectiveDate) ||
        !row.id || ids.has(row.id) || !["income", "expense"].includes(row.kind) ||
        row.effectiveDate < from || row.effectiveDate > to ||
        !Array.isArray(row.payments) || !row.payments.length) invalid();
    ids.add(row.id);
    const refund = row.financeOperation === "refund";
    if (refund && (row.kind !== "expense" || !row.id.startsWith("finance:"))) invalid();
    const negative = Boolean(row.isReversal) !== refund;
    const signed = item => {
      if (typeof item.amountMinor !== "string" || !/^[1-9][0-9]*$/.test(item.amountMinor) ||
          item.signedMinor !== (negative ? "-" : "") + item.amountMinor) invalid();
      return BigInt(item.signedMinor);
    };
    const value = signed(row);
    if (row.payments.reduce((sum, payment) => sum + signed(payment), 0n) !== value) invalid();
    group.count--;
    group[row.kind] -= value;
    totals[row.kind] -= value;
  }
  if (totals.income || totals.expense) invalid();
  for (const group of byCategory.values()) {
    if (group.count || group.income || group.expense) invalid();
  }
  return report;
}

export function smallExpenses(transactions, threshold) {
  const limit = BigInt(threshold);
  if (limit <= 0n) throw Error("INVALID_LIMIT");
  const groups = new Map();
  let net = 0n, purchases = 0, reversals = 0;
  for (const row of transactions) {
    if (row.kind !== "expense" || BigInt(row.amountMinor) > limit) continue;
    const amount = BigInt(row.signedMinor);
    net += amount;
    if (row.isReversal || row.financeOperation==="refund") reversals++;
    else purchases++;
    groups.set(row.categoryName, (groups.get(row.categoryName) ?? 0n) + amount);
  }
  return {net, purchases, reversals, categories: [...groups].sort((a,b) =>
    a[1] > b[1] ? -1 : a[1] < b[1] ? 1 : a[0].localeCompare(b[0]))};
}

export function createExpenseAnalysis(parseAmount, formatAmount) {
  const panel = document.querySelector("#small-expenses");
  const input = panel.querySelector("input");
  const status = panel.querySelector("output");
  const list = panel.querySelector("ul");
  let active, language;
  function refresh() {
    list.replaceChildren();
    status.textContent = "";
    if (!active || !input.value.trim()) return;
    const es = language === "es";
    const limit = parseAmount(input.value, active.currency);
    if (!limit) {
      status.textContent = es ? "Indica un importe positivo válido." : "Enter a valid positive amount.";
      return;
    }
    const display = value => formatAmount(String(value), language, active.currency);
    const {net,purchases,reversals,categories} = smallExpenses(active.transactions,limit);
    status.textContent = es ?
      `${purchases} ${purchases === 1 ? "gasto" : "gastos"} de hasta ${display(limit)} · ${reversals} ${reversals === 1 ? "ajuste" : "ajustes"} · Neto ${display(net)}` :
      `${purchases} ${purchases === 1 ? "expense" : "expenses"} up to ${display(limit)} · ${reversals} ${reversals === 1 ? "adjustment" : "adjustments"} · Net ${display(net)}`;
    for (const [name,total] of categories) {
      const item = document.createElement("li");
      item.textContent = name + " · " + display(total);
      list.append(item);
    }
  }
  input.addEventListener("input",refresh);
  return (report,locale) => {
    if (active !== report) input.value = "";
    active = report;
    language = locale;
    panel.hidden = !report;
    panel.querySelector("summary").textContent = locale === "es" ? "Gastos hormiga" : "Small expenses";
    panel.querySelector("span").textContent = (locale === "es" ? "Máximo por gasto" : "Maximum per expense") +
      (report ? " · " + report.currency : "");
    panel.querySelector("p").textContent = locale === "es" ?
      "Se cuenta cada compra una sola vez, incluso con pagos mixtos. Se restan los reversos fechados en este período." :
      "Each purchase counts once, including split payments. Reversals dated in this period are deducted.";
    refresh();
  };
}

// One expense per entry regardless of the number of payment lines.
// Keep all names seen during the period when a supplier has been renamed.
export function supplierTotals(transactions, missing) {
  const groups = new Map();
  for (const row of transactions ?? []) {
    if (row.kind!=="expense") continue;
    const id = row.supplierId ?? null;
    const group = groups.get(id) ?? {names:new Set(), purchases:0, reversals:0, net:0n};
    group.names.add(row.supplierName || missing);
    if (row.isReversal) group.reversals++;
    else group.purchases++;
    group.net += BigInt(row.signedMinor);
    groups.set(id,group);
  }
  if (groups.size===0 || (groups.size===1 && groups.has(null))) return [];
  return [...groups.values()].map(group=>({name:[...group.names].join(" / "),
    purchases:group.purchases,reversals:group.reversals,netMinor:String(group.net)}));
}
