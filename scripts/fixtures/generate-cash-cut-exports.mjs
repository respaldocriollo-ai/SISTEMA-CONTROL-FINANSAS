import { mkdir, writeFile } from "node:fs/promises";
import { buildCashCutFile, buildCashCutShareFile } from "../../public/cash-cut.js";

const output = new URL("../../artifacts/", import.meta.url);
await mkdir(output, { recursive: true });
const close = (date, id, values) => ({
  date, attentions: 1, attentionRevision: 1, itemizedAttentions: 1, closureId: id,
  closedAt: Date.parse(date + "T18:00:00Z"), currency: "USD", opening: "10000", cash: "0", internal: "0",
  expected: "10000", counted: "10000", difference: "0", transfer: "0", deposit: "0", creditCard: "0",
  debitCard: "0", legacyCard: "0", other: "0", assistantName: "PRIVATE_ASSISTANT_NAME",
  note: "PRIVATE_CLOSURE_NOTE", ...values,
});
const attendance = (id, date, amountMinor, payments) => ({
  id, originalId: id, date, amountMinor, signedMinor: amountMinor, currency: "USD",
  recordedAt: Date.parse(date + "T17:00:00Z"), isReversed: false, isReversal: false,
  assistantName: "PRIVATE_ASSISTANT_NAME", note: "PRIVATE_VISIT_NOTE", accountId: "PRIVATE_ACCOUNT_ID", payments,
});
const payment = (method, amountMinor) => ({ method, amountMinor, signedMinor: amountMinor });
const finance = (id, date) => ({
  id, originalId: id, date, recordedAt: Date.parse(date + "T18:30:00Z"), currency: "USD",
  operation: "payment", method: "transfer", signedMinor: "-50", principalMinor: "-30", interestMinor: "-15",
  feeMinor: "-5", isReversed: false, isReversal: false, contractName: "PRIVATE_CONTRACT_NAME",
});
const report = {
  project: "PRIVATE_PROJECT_NAME", account: "Caja Profesional 1", accountId: "PRIVATE_ACCOUNT_ID",
  otherAccount: "PRIVATE_OTHER_ACCOUNT", timeZone: "UTC", from: "2024-03-01", to: "2024-03-04",
  today: "2024-03-04", generatedAt: "2024-03-05T00:00:00Z", note: "PRIVATE_REPORT_NOTE",
  days: [
    close("2024-03-01", "PRIVATE_CLOSE_01", { opening:"10000",cash:"300",expected:"10300",counted:"10300",difference:"0",transfer:"200" }),
    close("2024-03-02", "PRIVATE_CLOSE_02", { opening:"10300",cash:"500",expected:"10800",counted:"10800",difference:"0" }),
    close("2024-03-03", "PRIVATE_CLOSE_03", { opening:"10800",cash:"400",expected:"11200",counted:"11150",difference:"-50",deposit:"150" }),
    { date:"2024-03-04", attentions:0, attentionRevision:1 },
  ],
  attendances: [
    attendance("PRIVATE_VISIT_01", "2024-03-01", "500", [payment("cash", "300"), payment("transfer", "200")]),
    attendance("PRIVATE_VISIT_02_UNSELECTED", "2024-03-02", "500", [payment("cash", "500")]),
    attendance("PRIVATE_VISIT_03", "2024-03-03", "550", [payment("cash", "400"), payment("deposit", "150")]),
  ],
  financeMovements: [finance("PRIVATE_FINANCE_01", "2024-03-01"), finance("PRIVATE_FINANCE_02_UNSELECTED", "2024-03-02"),
    finance("PRIVATE_FINANCE_03", "2024-03-03")],
};
report.visitNotes = report.attendances.map((v,i) => ({
  kind: "paid", entryId: v.id, date: v.date, recordedAt: v.recordedAt, category: "Consulta",
  note: ["Turno A-042", "UNSELECTED_NOTE", "=1+1"][i],
}));
const chosen = new Set(["2024-03-01", "2024-03-03"]);
const outputFile = async (name, blob) => writeFile(new URL(name, output), Buffer.from(await blob.arrayBuffer()));
await outputFile("shared-selected.pdf", buildCashCutShareFile(report, "es", chosen));
await outputFile("internal-selected.pdf", buildCashCutFile(report, "es", "pdf", chosen));
await outputFile("internal-selected.xlsx", buildCashCutFile(report, "es", "xlsx", chosen));
console.log("Generated 3 local cash-cut exports for 2024-03-01 and 2024-03-03.");
