import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { cashCutReportRoute } from "../src/cash-cut-report.ts";
import type { Database, Statement } from "../src/database.ts";
import { tokenHash } from "../src/identity/crypto.ts";

function adapter(sql: DatabaseSync): Database {
  return {
    prepare(query) {
      const statement = sql.prepare(query);
      let values: (string | number | null)[] = [];
      const binding: Statement = {
        bind(...params) { values = params; return binding; },
        async first<T>() { return (statement.get(...values) as T | undefined) ?? null; },
        async all<T>() { return { results: statement.all(...values) as T[] }; },
        async run() { return { meta: { changes: Number(statement.run(...values).changes) } }; },
      };
      return binding;
    },
    async batch() { throw new Error("Batch is unavailable in this fixture"); },
  };
}

test("cash-cut report limits data to the assigned account and preserves missing counts", async () => {
  const sql = new DatabaseSync(":memory:");
  try {
    const directory = new URL("../migrations/", import.meta.url);
    for (const name of readdirSync(directory).filter(name => name.endsWith(".sql")).sort()) {
      sql.exec(readFileSync(new URL(name, directory), "utf8"));
    }
    sql.exec(`
      INSERT INTO users VALUES ('owner','Owner','x',NULL),('assistant','Assistant','x',NULL);
      INSERT INTO families VALUES ('family','Family');
      INSERT INTO books(family_id,id,kind,name,currency,time_zone) VALUES ('family','book','project','Project','USD','UTC');
      INSERT INTO ledger_accounts(family_id,book_id,id,name,kind) VALUES
        ('family','book','a','Doctor A','cash'),('family','book','b','Doctor B','cash'),
        ('family','book','income','Professional services','income');
      INSERT INTO family_memberships VALUES ('family','owner','owner',NULL);
      INSERT INTO cashier_grants VALUES ('grant','family','book','assistant','owner',1,NULL);
      INSERT INTO cashier_accounts VALUES ('grant','family','book','a');
      INSERT INTO cash_activity VALUES
        ('family','book','a','2024-02-01',1,5,'private detail','','assistant',1),
        ('family','book','a','2024-02-01',2,6,'private detail','private reason','assistant',5),
        ('family','book','a','2024-02-02',1,0,'private detail','','assistant',1),
        ('family','book','b','2024-02-01',1,9,'other doctor','','owner',1);
      INSERT INTO cash_account_closures
        (family_id, book_id, account_id, effective_date, id, closed_by, closed_at, currency,
          opening_cash_minor, counted_cash_minor, cash_net_minor, transfer_net_minor, card_net_minor,
          other_net_minor, deposit_net_minor, credit_card_net_minor, debit_card_net_minor,
          internal_cash_net_minor, unspecified_count, note)
      VALUES
        ('family','book','a','2024-02-01','close-1','assistant',3,'USD',100,225,150,75,0,0,0,20,0,-25,1,'private note'),
        ('family','book','a','2024-02-03','close-3','assistant',3,'USD',100,100,0,0,0,0,0,0,0,0,0,'private note'),
        ('family','book','a','2024-02-04','close-4','assistant',3,'USD',100,100,0,0,0,0,0,0,0,0,0,'private note'),
        ('family','book','a','2024-02-05','close-5','assistant',3,'USD',100,100,0,0,0,0,0,0,0,0,0,'private note');
      INSERT INTO journal_entries
        (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,kind,cash_account_id,
         category_account_id,note,idempotency_key,request_hash,payment_lines,attendance_record)
      VALUES
        ('family','book','late-a','assistant','2024-02-01',4,'USD',1200,'income','a','income','',
         'late-a','hash-a','[{"accountId":"a","method":"transfer","amountMinor":1200}]',1),
        ('family','book','late-b','assistant','2024-02-01',4,'USD',500,'income','b','income','',
         'late-b','hash-b','[{"accountId":"b","method":"cash","amountMinor":500}]',0),
        ('family','book','before-close','assistant','2024-02-05',2,'USD',700,'income','a','income','',
         'before-close','hash-before','[{"accountId":"a","method":"cash","amountMinor":700}]',0);
      INSERT INTO journal_transfers
        (family_id,book_id,id,actor_id,effective_date,created_at,currency,amount_minor,
         from_account_id,to_account_id,note,idempotency_key,request_hash)
      VALUES
        ('family','book','into-a','owner','2024-02-03',5,'USD',900,'b','a','','into-a','hash-into'),
        ('family','book','out-of-a','owner','2024-02-04',5,'USD',1100,'a','b','','out-of-a','hash-out');
    `);
    const token = "a".repeat(64);
    sql.prepare("INSERT INTO sessions(token_hash,user_id,created_at,expires_at) VALUES (?,?,?,?)")
      .run(await tokenHash(token), "assistant", Date.now(), Date.now() + 60_000);
    const db = adapter(sql);
    const request = (accountId: string, to = "2024-02-29", cookie = token) => {
      const query = new URLSearchParams({ familyId: "family", accountId, from: "2024-02-01", to });
      return cashCutReportRoute(new Request("https://app.test/api/v1/books/book/cash-cut-report?" + query, {
        headers: { cookie: "__Host-finansas_session=" + cookie },
      }), db, new Headers());
    };
    const response = await request("a");
    assert.equal(response?.status, 200);
    const report = await response!.json();
    assert.equal(report.account, "Doctor A");
    assert.deepEqual(report.days.map((row: { attentions: number | null }) => row.attentions), [6, 0, null, null, null]);
    assert.equal(report.days[0].expected, "225");
    assert.equal(report.days[0].difference, "0");
    assert.equal(report.days[0].creditCard, "20");
    assert.equal(report.days[0].attentionAfterClose, 1);
    assert.equal(report.days[1].closureId, null);
    assert.deepEqual(report.attendances.map((item: { id: string; date: string; signedMinor: string; payments: unknown[] }) =>
      [item.id, item.date, item.signedMinor, item.payments]), [["late-a", "2024-02-01", "1200", [
        { method: "transfer", amountMinor: "1200", signedMinor: "1200" },
      ]]]);
    assert.deepEqual(report.days.filter((row: { closureId: string | null }) => row.closureId)
      .map((row: { date: string; changed: number }) => [row.date, row.changed]), [
        ["2024-02-01", 1], ["2024-02-03", 1], ["2024-02-04", 1], ["2024-02-05", 0],
      ]);
    assert.doesNotMatch(JSON.stringify(report), /private|other doctor/);
    assert.equal((await request("b"))?.status, 404);
    assert.equal((await request("a", "2026-02-29"))?.status, 400);
    assert.equal((await request("a", "2024-02-29", ""))?.status, 401);
    sql.exec("UPDATE cashier_grants SET revoked_at = 6 WHERE id = 'grant'");
    assert.equal((await request("a"))?.status, 404);
  } finally {
    sql.close();
  }
});

test("cash-cut workbook includes all February days or only the chosen dates", async () => {
  const { buildCashCutFile } = await import("../public/cash-cut.js" as string) as {
    buildCashCutFile(report: unknown, locale: string, format: string, selectedDates?: Set<string>): Blob;
  };
  const report = {
    project: "Consultorio", account: "Dra. Lucía", timeZone: "UTC",
    from: "2024-02-01", to: "2024-02-29", today: "2024-02-28", generatedAt: "2024-02-28T17:00:00Z",
    days: [{date: "2024-02-01", attentions: 0, attentionRevision: 1, closureId: null}],
    financeMovements: [{id:"finance-1",date:"2024-02-01",recordedAt:1709140000001,currency:"USD",
      operation:"disbursement",method:"transfer",signedMinor:"2500",principalMinor:"2500",interestMinor:"0",feeMinor:"0",
      originalId:"finance-1",isReversed:false,isReversal:false}],
    attendances: [{id: "attendance-1", date: "2024-02-01", amountMinor: "1000", signedMinor: "1000",
      originalId: "attendance-1", currency: "USD", recordedAt: 1709140000000, isReversed: false,
      isReversal: false, payments: [
        {method: "cash", amountMinor: "600", signedMinor: "600"},
        {method: "transfer", amountMinor: "400", signedMinor: "400"},
      ]}, {id: "reversal-1", originalId: "attendance-1", date: "2024-02-02", amountMinor: "1000",
      signedMinor: "-1000", currency: "USD", recordedAt: 1709226400000, isReversed: true, isReversal: true,
      payments: [{method: "cash", amountMinor: "600", signedMinor: "-600"},
        {method: "transfer", amountMinor: "400", signedMinor: "-400"}]}],
  };
  const full = await buildCashCutFile(report, "es", "xlsx").text();
  assert.match(full, /name="Detalle diario"/);
  assert.match(full, /name="Resumen"/);
  assert.match(full, /name="Atenciones y finanzas"/);
  assert.match(full, /autoFilter ref="A1:T30"/);
  assert.match(full, /attendance-1/);
  assert.match(full, /autoFilter ref="A1:O4"/);
  assert.match(full, /6\.00/);
  assert.match(full, /4\.00/);
  assert.match(full, /reversal-1/);
  assert.match(full, /finance-1/);
  assert.match(full, /-6\.00/);
  assert.match(full, /state="frozen"/);
  assert.match(full, /<c r="B2" s="\d+"><v>0<\/v><\/c>/);
  assert.match(full, /Fecha futura/);
  const pdf = await buildCashCutFile(report, "es", "pdf").text();
  assert.ok(pdf.includes(Buffer.from("Detalle de atenciones pagadas").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Movimientos de financiamiento").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Transferencia").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Transferencia: 4.00 USD").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Reverso de atención", "latin1").toString("hex")));
  assert.ok(pdf.includes(Buffer.from("Efectivo: -6.00 USD").toString("hex")));
  const selection = new Set(["2024-02-01", "2024-02-29"]);
  const chosen = await buildCashCutFile(report, "es", "xlsx", selection).text();
  assert.match(chosen, /autoFilter ref="A1:T3"/);
  assert.match(chosen, /attendance-1/);
  assert.match(chosen, /2024-02-29/);
  assert.doesNotMatch(chosen, /2024-02-15/);
  const onlyLaterDate = await buildCashCutFile(report, "es", "xlsx", new Set(["2024-02-29"])).text();
  assert.doesNotMatch(onlyLaterDate, /attendance-1/);
});

test("monthly PDF shows each saved close's method totals and preserves non-consecutive selection", async () => {
  const { buildCashCutFile } = await import("../public/cash-cut.js" as string) as {
    buildCashCutFile(report: unknown, locale: string, format: string, selectedDates?: Set<string>): Blob;
  };
  const close = (date: string, id: string, patch: Record<string, string | number>) => ({
    date, attentions: 2, itemizedAttentions: 2, closureId: id, closedAt: Date.parse(date + "T18:00:00Z"),
    currency: "USD", opening: "100", cash: "0", internal: "0", expected: "100", counted: "100", difference: "0",
    transfer: "0", deposit: "0", creditCard: "0", debitCard: "0", legacyCard: "0", other: "0", ...patch,
  });
  const report = {
    project: "Shop", account: "Cash 1", timeZone: "UTC", from: "2024-02-01", to: "2024-02-03",
    today: "2024-02-03", generatedAt: "2024-02-04T00:00:00Z", attendances: [], financeMovements: [],
    days: [
      close("2024-02-01", "close-1", {opening:"100",cash:"600",internal:"-25",expected:"675",counted:"675",difference:"0",
        transfer:"400",deposit:"0",creditCard:"200"}),
      {date:"2024-02-02",attentions:3,attentionRevision:1},
      close("2024-02-03", "close-3", {opening:"675",cash:"0",internal:"0",expected:"675",counted:"650",difference:"-25"}),
    ],
  };
  const pdfText = async (locale: string, selected?: Set<string>) =>
    buildCashCutFile(report, locale, "pdf", selected).text();
  const fullEs = await pdfText("es");
  for (const phrase of ["Desglose neto por método", "Efectivo neto: 6.00 USD", "Traslados internos netos: -0.25 USD",
    "Transferencias netas: 4.00 USD", "Tarjeta crédito neta: 2.00 USD", "Tarjeta débito neta: 0.00 USD"])
    assert.ok(fullEs.includes(Buffer.from(phrase, "latin1").toString("hex")), phrase);
  const selected = new Set(["2024-02-01", "2024-02-03"]);
  const selectedEn = await pdfText("en", selected);
  assert.ok(selectedEn.includes(Buffer.from("Net breakdown by method").toString("hex")));
  assert.ok(selectedEn.includes(Buffer.from("Net cash: 6.00 USD").toString("hex")));
  assert.ok(selectedEn.includes(Buffer.from("2024-02-03").toString("hex")));
  assert.ok(!selectedEn.includes(Buffer.from("2024-02-02").toString("hex")));
});

test("one PDF for sharing and downloading, including only authorized visit notes in ES and EN", async () => {
  const { buildCashCutFile, buildCashCutShareFile } = await import("../public/cash-cut.js" as string) as {
    buildCashCutFile(report: unknown, locale: string, format: string, selectedDates?: Set<string>): Blob;
    buildCashCutShareFile(report: unknown, locale: string, selectedDates?: Set<string>): Blob;
  };
  const privateReport = {
    project: "PRIVATE_PROJECT_NAME", account: "Dra. Lucía", otherAccount: "PRIVATE_OTHER_ACCOUNT",
    timeZone: "UTC", from: "2024-02-01", to: "2024-02-01", today: "2024-02-01",
    generatedAt: "2024-02-02T00:00:00Z", closedByUsername: "PRIVATE_ASSISTANT_NAME",
    note: "PRIVATE_CLOSURE_NOTE", days: [{date:"2024-02-01",attentions:1,itemizedAttentions:1,
      closureId:"PRIVATE_CLOSE_ID",closedAt:1706810400000,closedByUsername:"PRIVATE_ASSISTANT_NAME",note:"PRIVATE_CLOSURE_NOTE",
      currency:"USD",opening:"10000",cash:"600",internal:"0",expected:"10600",counted:"10600",difference:"0",
      transfer:"400",deposit:"0",creditCard:"0",debitCard:"0",legacyCard:"0",other:"0"}],
    visitNotes:[{entryId:"PRIVATE_ATTENDANCE_ID",date:"2024-02-01",recordedAt:1706800000000,kind:"paid",category:"Control",note:"Turno X-201"}],
    attendances: [{id:"PRIVATE_ATTENDANCE_ID",originalId:"PRIVATE_ORIGINAL_ID",date:"2024-02-01",amountMinor:"1000",
      signedMinor:"1000",currency:"USD",recordedAt:1706800000000,isReversed:false,isReversal:false,
      assistantName:"PRIVATE_ASSISTANT_NAME",note:"PRIVATE_VISIT_NOTE",accountId:"PRIVATE_ACCOUNT_ID",payments:[
        {method:"cash",amountMinor:"600",signedMinor:"600"},{method:"transfer",amountMinor:"400",signedMinor:"400"}]}],
    financeMovements: [{id:"PRIVATE_FINANCE_ID",originalId:"PRIVATE_CONTRACT_ID",contractName:"PRIVATE_CONTRACT_NAME",
      date:"2024-02-01",recordedAt:1706800000000,currency:"USD",operation:"payment",method:"transfer",
      signedMinor:"-300",principalMinor:"-200",interestMinor:"-80",feeMinor:"-20",isReversed:false,isReversal:false}],
  };
  const phrase = (pdf: string, text: string) => pdf.includes(Buffer.from(text, "latin1").toString("hex"));
  for (const [locale, expected] of [["es", ["Nota de atención", "Control", "Efectivo: 6.00 USD", "Transferencia: 4.00 USD"]],
    ["en", ["Visit note", "Control", "Cash: 6.00 USD", "Transfer: 4.00 USD"]]] as const) {
    const shared = await buildCashCutShareFile(privateReport, locale).text();
    for (const text of expected) assert.ok(phrase(shared, text), text);
    assert.equal(shared,await buildCashCutFile(privateReport,locale,"pdf").text());
    assert.ok(phrase(shared,"Turno X-201"));
    assert.ok(phrase(shared,"PRIVATE_CLOSE_ID"));
    for (const secret of ["PRIVATE_OTHER_ACCOUNT", "PRIVATE_ASSISTANT_NAME", "PRIVATE_CLOSURE_NOTE",
      "PRIVATE_VISIT_NOTE", "PRIVATE_ACCOUNT_ID", "PRIVATE_ORIGINAL_ID", "PRIVATE_CONTRACT_ID", "PRIVATE_CONTRACT_NAME"])
      assert.ok(!phrase(shared, secret), secret);
  }
  const internal = await buildCashCutFile(privateReport, "es", "pdf").text();
  assert.ok(phrase(internal, "PRIVATE_PROJECT_NAME"));
  assert.ok(phrase(internal, "PRIVATE_ATTENDANCE_ID"));
  assert.ok(phrase(internal, "PRIVATE_FINANCE_ID"));
  assert.ok(phrase(internal, "Apertura: 100.00 USD"));
});

test("discrepancy filters distinguish shortage from surplus without changing exported dates", async () => {
  const { classifyCashCutDifference, filterCashCutDays, buildCashCutShareFile } = await import("../public/cash-cut.js" as string) as {
    classifyCashCutDifference(value: string | null): string;
    filterCashCutDays(days: unknown[], filter: string): {date: string}[];
    buildCashCutShareFile(report: unknown, locale: string, selectedDates?: Set<string>): Blob;
  };
  const days = [
    {date:"2024-03-01",closureId:"short",difference:"-75"},
    {date:"2024-03-02",closureId:"balanced",difference:"0"},
    {date:"2024-03-03",closureId:"surplus",difference:"125"},
    {date:"2024-03-04",closureId:null,difference:null},
  ];
  assert.equal(classifyCashCutDifference("-1"), "shortage");
  assert.equal(classifyCashCutDifference("0"), "balanced");
  assert.equal(classifyCashCutDifference("1"), "surplus");
  assert.equal(classifyCashCutDifference(null), "none");
  assert.deepEqual(filterCashCutDays(days, "mismatch").map(day => day.date), ["2024-03-01", "2024-03-03"]);
  assert.deepEqual(filterCashCutDays(days, "shortage").map(day => day.date), ["2024-03-01"]);
  assert.deepEqual(filterCashCutDays(days, "surplus").map(day => day.date), ["2024-03-03"]);

  const selectedDates = new Set(["2024-03-01", "2024-03-03"]);
  const before = [...selectedDates];
  filterCashCutDays(days, "shortage");
  assert.deepEqual([...selectedDates], before);
  const shared = await buildCashCutShareFile({project:"Hidden",account:"Cash 1",from:"2024-03-01",to:"2024-03-04",
    days:days.map(row=>({...row,attentions:0,currency:"USD",opening:"0",expected:"0",counted:"0",closedAt:1,
      cash:"0",internal:"0",transfer:"0",deposit:"0",creditCard:"0",debitCard:"0",legacyCard:"0",other:"0"})),
    attendances:[],financeMovements:[]}, "es", selectedDates).text();
  assert.ok(shared.includes(Buffer.from("2024-03-01").toString("hex")));
  assert.ok(shared.includes(Buffer.from("2024-03-03").toString("hex")));
  assert.ok(!shared.includes(Buffer.from("2024-03-02").toString("hex")));
  const source = readFileSync(new URL("../public/cash-cut.js", import.meta.url), "utf8");
  for (const label of ["Solo faltantes", "Solo sobrantes", "Shortages only", "Surpluses only", "Faltante", "Shortage"])
    assert.ok(source.includes(label), label);
});

test("a cash-cut part must match the requested range before merging", async () => {
  const { validateCashCutPart } = await import("../public/cash-cut.js" as string) as {
    validateCashCutPart(part: unknown, range: { from: string; to: string }): unknown;
  };
  const range = { from: "2026-12-01", to: "2026-12-31" };
  const part = { ...range, days: [{ date: range.from }], attendances: [{ date: range.to, payments: [] }], financeMovements: [] };
  assert.equal(validateCashCutPart(part, range), part);
  assert.throws(() => validateCashCutPart({ ...part, from: range.to }, range), /INVALID_REPORT_RESPONSE/);
  assert.throws(() => validateCashCutPart({ ...part, days: [{ date: "2027-01-01" }] }, range), /INVALID_REPORT_RESPONSE/);
  assert.throws(() => validateCashCutPart({ ...part, attendances: null }, range), /INVALID_REPORT_RESPONSE/);
});
