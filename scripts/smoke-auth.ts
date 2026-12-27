import {enrollmentCode} from "./check-enrollment.ts";
import {checkTelegramJournal} from "./check-telegram-journal.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { encryptTotp, randomToken, tokenHash, totpAt } from "../src/identity/crypto.ts";

const port = process.env.FINANSAS_SMOKE_PORT ?? "8787";
assert.match(port, /^\d{1,5}$/);
const origin = "http://127.0.0.1:" + port;
const { password, totpHex, key: fixtureKey } = JSON.parse(readFileSync(".wrangler/local-fixture/account.json", "utf8"));
// Reset only the counters of the dedicated local smoke identities.
const scopes = await Promise.all(["ip:local", "ip:127.0.0.1", "ip:::1", "ip:::ffff:127.0.0.1",
  "recovery-ip:local", "recovery-ip:127.0.0.1",
  "user:synthetic-owner", "user:synthetic-cashier", "user:synthetic-peer", "recovery-user:synthetic-peer"].map(tokenHash));
const peerSecret = await encryptTotp(Uint8Array.from(Buffer.from(totpHex, "hex")), fixtureKey, "synthetic-peer");
const cashierSecret = await encryptTotp(Uint8Array.from(Buffer.from(totpHex, "hex")), fixtureKey, "synthetic-cashier");
const persistArgs = process.env.FINANSAS_LOCAL_STATE ? ["--persist-to", process.env.FINANSAS_LOCAL_STATE] : [];
const setup = spawnSync("node", ["node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--local", ...persistArgs, "--command",
  `DELETE FROM login_limits WHERE scope_hash IN (${scopes.map(hash => "'" + hash + "'").join(",")});
   UPDATE totp_credentials SET last_accepted_step = NULL WHERE user_id IN ('synthetic-owner','synthetic-cashier','synthetic-peer');
   UPDATE totp_credentials SET encrypted_secret = '${peerSecret}' WHERE user_id = 'synthetic-peer';
   UPDATE totp_credentials SET encrypted_secret = '${cashierSecret}' WHERE user_id = 'synthetic-cashier';
   UPDATE recovery_codes SET consumed_at = 1 WHERE user_id IN ('synthetic-owner','synthetic-peer','synthetic-cashier') AND issued_by IS NOT NULL AND consumed_at IS NULL;
   UPDATE cashier_grants SET revoked_at = 1 WHERE user_id = 'synthetic-cashier'
     AND family_id = 'synthetic-family' AND book_id = 'synthetic-shop' AND revoked_at IS NULL;`], { encoding: "utf8" });
assert.equal(setup.status, 0, setup.stderr);
const code = await totpAt(Uint8Array.from(Buffer.from(totpHex, "hex")), Math.floor(Date.now() / 30_000));
const post = (path: string, data: unknown, cookie?: string) => fetch(origin + "/api/v1/auth/" + path, {
  method: "POST",
  headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(data),
});
const denied = await fetch(origin + "/api/v1/auth/me");
assert.equal(denied.status, 401);
const login = await post("login", { username: "piloto", password, code, trust: true, deviceName: "Teléfono de prueba" });
assert.equal(login.status, 200, JSON.stringify(await login.clone().json()));
const [session, device] = login.headers.getSetCookie().map(value => value.split(";")[0]);
assert.ok(session.startsWith("__Host-finansas_session="));
assert.ok(device.startsWith("__Host-finansas_device="));
const me = await fetch(origin + "/api/v1/auth/me", { headers: { cookie: session } });
assert.equal((await me.json()).user.username, "piloto");
assert.equal((await post("login", { username: "piloto", password, code })).status, 401);
const booksUrl = origin + "/api/v1/books";
const list = await fetch(booksUrl, { headers: { cookie: session } });
assert.equal(list.status, 200);
const { books } = await list.json();
assert.ok(books.some((book: { id: string }) => book.id === "synthetic-home"));
assert.ok(books.every((book: {familyId:string;familyName:string;kind:string;role:string}) =>
  book.familyId==="synthetic-family" || (/^family-[a-f0-9]{64}$/.test(book.familyId) &&
  book.kind==="household" && book.role==="owner" && book.familyName==="Familia local independiente")));
const entitiesUrl = origin + "/api/v1/families/synthetic-family/legal-entities";
const testSuffix = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
const firstTaxIdentifier = "179" + testSuffix;
const correctedTaxIdentifier = "180" + testSuffix;
const createEntity = (data: unknown) => fetch(entitiesUrl, { method: "POST",
  headers: { cookie: session, origin, "content-type": "application/json" }, body: JSON.stringify(data),
});
const entityResponse = await createEntity({ name: "Titular piloto " + testSuffix, country: "EC", taxIdentifier: firstTaxIdentifier });
assert.equal(entityResponse.status, 201, JSON.stringify(await entityResponse.clone().json()));
const { legalEntity } = await entityResponse.json();
assert.equal((await createEntity({ name: "Duplicado", country: "EC", taxIdentifier: firstTaxIdentifier })).status, 409);
assert.equal((await createEntity({ name: "Inválido", country: "Ecuador", taxIdentifier: "1" })).status, 400);
assert.equal((await fetch(origin + "/api/v1/families/synthetic-other/legal-entities", { headers: { cookie: session } })).status, 404);
const entityHistoryUrl = entitiesUrl + "/" + legalEntity.id + "/events";
const initialEntityHistory = await fetch(entityHistoryUrl, { headers: { cookie: session } });
assert.equal(initialEntityHistory.status, 200);
assert.equal((await initialEntityHistory.json()).events[0].action, "created");
const draft = { name: "Proyecto de prueba", currency: "USD", timeZone: "America/Guayaquil", legalEntityId: legalEntity.id };
const createBook = (familyId: string) => fetch(booksUrl, { method: "POST",
  headers: { cookie: session, origin, "content-type": "application/json" },
  body: JSON.stringify({ ...draft, familyId }),
});
assert.equal((await createBook("synthetic-other")).status, 404);
const createdBook = await createBook("synthetic-family");
assert.equal(createdBook.status, 201);
const { book: project } = await createdBook.json();
assert.equal(project.legalEntityId, legalEntity.id);
const listedProject = await fetch(booksUrl, { headers: { cookie: session } });
assert.equal((await listedProject.json()).books.find((book: { id: string }) => book.id === project.id).legalEntityId, legalEntity.id);
const projectPath = booksUrl + "/" + project.id;
const projectScope = "?familyId=synthetic-family";
const assignmentHistory = await fetch(projectPath + "/legal-entity-events?familyId=synthetic-family", { headers: { cookie: session } });
assert.equal(assignmentHistory.status, 200);
assert.equal((await assignmentHistory.json()).events[0].newLegalEntityId, legalEntity.id);
assert.equal((await fetch(projectPath + "/legal-entity-events?familyId=synthetic-family")).status, 401);
const catalog = async (path: string, method: string, data: unknown) => fetch(projectPath + path + projectScope, {
  method, headers: { cookie: session, origin, "content-type": "application/json" }, body: JSON.stringify(data),
});
const homeTemplatesPath = "/api/v1/books/synthetic-home/category-templates?familyId=synthetic-family";
const projectTemplatesPath = projectPath + "/category-templates" + projectScope;
const projectTemplatesEnglishPath = projectTemplatesPath + "&locale=en";
assert.equal((await fetch(origin + homeTemplatesPath)).status, 401);
const homeTemplates = await (await fetch(origin + homeTemplatesPath, { headers: { cookie: session } })).json();
assert.equal(homeTemplates.bookKind, "household");
assert.equal(homeTemplates.templates.find((item: { key: string }) => item.key === "health-insurance").name, "Seguro de salud");
assert.equal(homeTemplates.templates.find((item: { key: string }) => item.key === "education-programs").kind, "expense");
const selectedHomeKeys = ["education", "health-insurance", "sports"];
const applyHomeTemplates = () => fetch(origin + homeTemplatesPath, { method: "POST",
  headers: { cookie: session, origin, "content-type": "application/json" }, body: JSON.stringify({ templateKeys: selectedHomeKeys }),
});
const appliedHome = await applyHomeTemplates();
assert.equal(appliedHome.status, 200, JSON.stringify(await appliedHome.clone().json()));
const appliedHomeBody = await appliedHome.json();
assert.equal(appliedHomeBody.includedCount, 3);
assert.equal((await (await applyHomeTemplates()).json()).includedCount, 3);
const manualSales = await catalog("/accounts", "POST", { name: "Ventas", kind: "income" });
assert.equal(manualSales.status, 201);
const currentProjectTemplates = await (await fetch(projectTemplatesPath, { headers: { cookie: session } })).json();
assert.equal(currentProjectTemplates.bookKind, "project");
assert.equal(currentProjectTemplates.templates.find((item: { key: string }) => item.key === "sales").included, true);
const englishProjectTemplates = await (await fetch(projectTemplatesEnglishPath, { headers: { cookie: session } })).json();
assert.equal(englishProjectTemplates.templates.find((item: { key: string }) => item.key === "sales").name, "Sales");
assert.equal(englishProjectTemplates.templates.find((item: { key: string }) => item.key === "sales").included, true);
assert.equal((await fetch(projectTemplatesPath, { method: "POST", headers: { cookie: session, origin, "content-type": "application/json" },
  body: JSON.stringify({ templateKeys: ["education"] }) })).status, 400);
const selectedProjectKeys = ["sales", "services", "supplies-materials"];
const applyProjectTemplates = () => fetch(projectTemplatesEnglishPath, { method: "POST",
  headers: { cookie: session, origin, "content-type": "application/json" }, body: JSON.stringify({ templateKeys: selectedProjectKeys }),
});
const appliedProjectTemplates = await applyProjectTemplates();
assert.equal(appliedProjectTemplates.status, 200);
assert.equal((await appliedProjectTemplates.json()).includedCount, 2);
assert.equal((await (await applyProjectTemplates()).json()).includedCount, 2);
const projectCatalog = await (await fetch(projectPath + "/accounts" + projectScope + "&includeArchived=true", { headers: { cookie: session } })).json();
assert.equal(projectCatalog.accounts.filter((item: { name: string }) => item.name === "Ventas").length, 1);
const homeCatalog = await (await fetch(origin + "/api/v1/books/synthetic-home/accounts?familyId=synthetic-family&includeArchived=true",
  { headers: { cookie: session } })).json();
const educationCategory = homeCatalog.accounts.find((item: { name: string }) => item.name === "Educación escolar");
const archiveEducation = await fetch(origin + "/api/v1/books/synthetic-home/accounts/" + educationCategory.id + "?familyId=synthetic-family", {
  method: "PATCH", headers: { cookie: session, origin, "content-type": "application/json" }, body: JSON.stringify({ archived: true }),
});
assert.equal(archiveEducation.status, 200);
assert.equal((await (await applyHomeTemplates()).json()).includedCount, 3);
const archivedHomeTemplates = await (await fetch(origin + homeTemplatesPath, { headers: { cookie: session } })).json();
assert.ok(archivedHomeTemplates.templates.find((item: { key: string }) => item.key === "education").archivedAt);
const renamed = await catalog("", "PATCH", { name: "Panadería de pruebas" });
assert.equal((await renamed.json()).book.name, "Panadería de pruebas");
const entityChanged = await fetch(entitiesUrl + "/" + legalEntity.id, { method: "PATCH",
  headers: { cookie: session, origin, "content-type": "application/json" },
  body: JSON.stringify({ name: "Titular actualizado " + testSuffix, country: "EC", taxIdentifier: correctedTaxIdentifier, reason: "Corrección de dato inicial" }),
});
assert.equal(entityChanged.status, 200, JSON.stringify(await entityChanged.clone().json()));
assert.equal((await fetch(entityHistoryUrl, { headers: { cookie: session } })).status, 200);
const historyAfterUpdate = await (await fetch(entityHistoryUrl, { headers: { cookie: session } })).json();
assert.ok(historyAfterUpdate.events.some((event: { action: string; reason: string }) => event.action === "updated" && event.reason === "Corrección de dato inicial"));
const addedCategory = await catalog("/accounts", "POST", { name: "Harina", kind: "expense" });
assert.equal(addedCategory.status, 201);
const { account: category } = await addedCategory.json();
const retired = await catalog("/accounts/" + category.id, "PATCH", { archived: true });
assert.equal((await retired.json()).account.archivedAt > 0, true);
const existingAccounts = await fetch(projectPath + "/accounts" + projectScope, { headers: { cookie: session } });
const activeAccounts = (await existingAccounts.json()).accounts;
assert.ok(activeAccounts.some((item: { name: string }) => item.name === "Supplies and materials"));
assert.ok(!activeAccounts.some((item: { id: string }) => item.id === category.id));
const fullCatalog = await fetch(projectPath + "/accounts" + projectScope + "&includeArchived=true", { headers: { cookie: session } });
assert.equal((await fullCatalog.json()).accounts.some((item: { id: string; archivedAt: number }) =>
  item.id === category.id && item.archivedAt > 0), true);
const reopened = await catalog("/accounts/" + category.id, "PATCH", { archived: false, name: "Ingredientes" });
assert.equal((await reopened.json()).account.name, "Ingredientes");
const yesterday = new Date(Date.now() - 2 * 86_400_000).toISOString().slice(0, 10);
const lockedProjectResponse = await createBook("synthetic-family");
assert.equal(lockedProjectResponse.status, 201);
const lockedProject = (await lockedProjectResponse.json()).book;
const lockedProjectPath = booksUrl + "/" + lockedProject.id;
const lockedProjectScope = "?familyId=synthetic-family";
const lockedCatalog = (path: string, method: string, data: unknown) => fetch(lockedProjectPath + path + lockedProjectScope, {
  method, headers: { cookie: session, origin, "content-type": "application/json" }, body: JSON.stringify(data),
});
const projectCashResponse = await lockedCatalog("/accounts", "POST", { name: "Caja titular " + testSuffix, kind: "cash" });
const projectExpenseResponse = await lockedCatalog("/accounts", "POST", { name: "Gasto titular " + testSuffix, kind: "expense" });
assert.deepEqual([projectCashResponse.status, projectExpenseResponse.status], [201, 201]);
const projectCash = (await projectCashResponse.json()).account;
const projectExpense = (await projectExpenseResponse.json()).account;
const projectActivity = await fetch(lockedProjectPath + "/entries" + lockedProjectScope, { method: "POST",
  headers: { cookie: session, origin, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
  body: JSON.stringify({ kind: "expense", effectiveDate: yesterday, amountMinor: "100", currency: "USD",
    cashAccountId: projectCash.id, categoryAccountId: projectExpense.id, note: "Movimiento para fijar titular",
    lateReason: "Registro tardío de la prueba" }),
});
assert.equal(projectActivity.status, 201, JSON.stringify(await projectActivity.clone().json()));
const archivedBooksUrl = booksUrl + "?archived=true&familyId=synthetic-family";
const projectEntriesUrl = lockedProjectPath + "/entries" + lockedProjectScope +
  "&from=" + yesterday + "&to=" + yesterday;
const entryResponse = await projectActivity.json();
const projectEntryId = entryResponse.entry.id;
assert.equal((await lockedCatalog("", "PATCH", { archived: true })).status, 200);
const regularBooks = await (await fetch(booksUrl, { headers: { cookie: session } })).json();
assert.ok(!regularBooks.books.some((book: { id: string }) => book.id === lockedProject.id));
const archivedBooksResponse = await fetch(archivedBooksUrl, { headers: { cookie: session } });
assert.equal(archivedBooksResponse.status, 200);
const archivedBooks = (await archivedBooksResponse.json()).books;
assert.ok(archivedBooks.some((book: { id: string; archivedAt: string }) => book.id === lockedProject.id && book.archivedAt));
assert.equal((await fetch(booksUrl + "?archived=true&familyId=synthetic-other", { headers: { cookie: session } })).status, 404);
const restoredBook = await lockedCatalog("", "PATCH", { archived: false });
assert.equal(restoredBook.status, 200);
assert.equal((await restoredBook.json()).book.archivedAt, null);
const restoredProjectEntries = await fetch(projectEntriesUrl, { headers: { cookie: session } });
assert.equal(restoredProjectEntries.status, 200);
assert.ok((await restoredProjectEntries.json()).entries.some((item: {id: string}) => item.id === projectEntryId));

const familySummaryUrl = origin + "/api/v1/reports/summary" + projectScope +
  "&from=" + yesterday + "&to=" + yesterday;
const readFamilySummary = async () => {
  const response = await fetch(familySummaryUrl, { headers: { cookie: session } });
  assert.equal(response.status, 200);
  return response.json();
};
const priorFamilySummary = await readFamilySummary();
const penProjectResponse = await fetch(booksUrl, { method: "POST",
  headers: { cookie: session, origin, "content-type": "application/json" },
  body: JSON.stringify({ ...draft, name: "Proyecto en soles " + testSuffix, currency: "PEN", familyId: "synthetic-family" }),
});
assert.equal(penProjectResponse.status, 201);
const penProject = (await penProjectResponse.json()).book;
assert.equal(penProject.currency, "PEN");
const familySummary = await readFamilySummary();
const currencyRow = (report: { totals: { currency: string; bookCount: number }[] }, currency: string) =>
  report.totals.find(row => row.currency === currency);
assert.ok(currencyRow(priorFamilySummary, "USD"));
assert.deepEqual(currencyRow(familySummary, "USD"), currencyRow(priorFamilySummary, "USD"));
assert.equal(currencyRow(familySummary, "PEN")?.bookCount,
  (currencyRow(priorFamilySummary, "PEN")?.bookCount ?? 0) + 1);
assert.deepEqual(Object.keys(familySummary).sort(), ["from", "to", "totals"]);
const monitored = await (await fetch(familySummaryUrl + "&monitor=1", { headers: { cookie: session } })).json();
assert.deepEqual(monitored.totals, familySummary.totals);
assert.ok(Array.isArray(monitored.concentration));
const base = booksUrl + "/synthetic-home/";
const scope = "?familyId=synthetic-family";
const range = scope + "&from=" + yesterday + "&to=" + yesterday;
const summary = async () => {
  const response = await fetch(base + "summary" + range, { headers: { cookie: session } });
  assert.equal(response.status, 200);
  return await response.json();
};
const before = await summary();
const entryKey = crypto.randomUUID();
const entry = {
  kind: "expense", effectiveDate: yesterday, amountMinor: "2599", currency: "USD",
  cashAccountId: "test-cash", categoryAccountId: "test-expense", note: "Compra de prueba",
};
const createEntry = (input: unknown) => fetch(base + "entries" + scope, { method: "POST",
  headers: { cookie: session, origin, "content-type": "application/json", "idempotency-key": entryKey },
  body: JSON.stringify(input),
});
assert.equal((await createEntry(entry)).status, 422);
const lateEntry = { ...entry, lateReason: "Recibo entregado después del cierre" };
assert.equal((await createEntry({ ...lateEntry, currency: "PEN" })).status, 400);
const [stored, reissued] = await Promise.all([createEntry(lateEntry), createEntry(lateEntry)]);
assert.equal(stored.status, 201, JSON.stringify(await stored.clone().json()));
assert.equal(reissued.status, 201);
const { entry: recorded } = await stored.json();
assert.deepEqual(await reissued.json(), { entry: recorded });
const notices = await fetch(base + "notifications" + scope, { headers: { cookie: session } });
assert.equal(notices.status, 200);
assert.equal((await notices.json()).notifications.filter((notice: { entryId: string }) => notice.entryId === recorded.id).length, 1);
assert.equal((await createEntry({ ...lateEntry, amountMinor: "2600" })).status, 409);
const lockedEntityChange = await fetch(entitiesUrl + "/" + legalEntity.id, { method: "PATCH",
  headers: { cookie: session, origin, "content-type": "application/json" },
  body: JSON.stringify({ name: "Titular actualizado " + testSuffix, country: "EC", taxIdentifier: "181" + testSuffix, reason: "Intento tardío de RUC" }),
});
assert.equal(lockedEntityChange.status, 409);
const secondEntityResponse = await createEntity({ name: "Segundo titular " + testSuffix, country: "PE", taxIdentifier: "201" + testSuffix });
assert.equal(secondEntityResponse.status, 201);
const secondEntity = (await secondEntityResponse.json()).legalEntity;
const updateSecondEntity = (archived: boolean) => fetch(entitiesUrl + "/" + secondEntity.id, { method: "PATCH",
  headers: { cookie: session, origin, "content-type": "application/json" },
  body: JSON.stringify({ name: secondEntity.name, country: secondEntity.country, taxIdentifier: secondEntity.taxIdentifier,
    archived, reason: archived ? "Titular fuera de uso" : "Titular vuelve a estar activo" }),
});
const archivedEntity = await updateSecondEntity(true);
assert.equal(archivedEntity.status, 200, JSON.stringify(await archivedEntity.clone().json()));
assert.ok((await archivedEntity.json()).legalEntity.archivedAt);
const archivedProject = await fetch(booksUrl, { method: "POST", headers: { cookie: session, origin, "content-type": "application/json" },
  body: JSON.stringify({ ...draft, familyId: "synthetic-family", legalEntityId: secondEntity.id, name: "No asignar titular archivado" }),
});
assert.equal(archivedProject.status, 404, JSON.stringify(await archivedProject.clone().json()));
const restoredEntity = await updateSecondEntity(false);
assert.equal(restoredEntity.status, 200);
const secondEntityHistory = await (await fetch(entitiesUrl + "/" + secondEntity.id + "/events", { headers: { cookie: session } })).json();
assert.ok(secondEntityHistory.events.some((event: { action: string }) => event.action === "archived"));
assert.ok(secondEntityHistory.events.some((event: { action: string }) => event.action === "restored"));
assert.equal((await lockedCatalog("", "PATCH", { legalEntityId: secondEntity.id, reason: "Prueba de cambio con historial" })).status, 409);
const after = await summary();
assert.equal(BigInt(after.expenseMinor) - BigInt(before.expenseMinor), 2599n);
const cashAccountResponse = await catalog("/accounts", "POST", { name: "Caja", kind: "cash" });
const cardAccountResponse = await catalog("/accounts", "POST", { name: "Liquidación de tarjeta", kind: "cash" });
const incomeAccountResponse = await catalog("/accounts", "POST", { name: "Ventas", kind: "income" });
assert.deepEqual([cashAccountResponse.status, cardAccountResponse.status, incomeAccountResponse.status], [201, 201, 201]);
const cashAccount = (await cashAccountResponse.json()).account.id;
const cardAccount = (await cardAccountResponse.json()).account.id;
const incomeAccount = (await incomeAccountResponse.json()).account.id;
const mixedIncome = { kind: "income", effectiveDate: yesterday, currency: "USD", amountMinor: "10000",
  cashAccountId: cashAccount, categoryAccountId: incomeAccount, lateReason: "Cierre retrospectivo de prueba",
  payments: [{ method: "cash", accountId: cashAccount, amountMinor: "6000" },
    { method: "card", accountId: cardAccount, amountMinor: "4000" }],
};
const mixedKey = crypto.randomUUID();
const sendMixed = (entry: unknown) => fetch(projectPath + "/entries" + projectScope, {
  method: "POST", headers: { cookie: session, origin, "content-type": "application/json", "idempotency-key": mixedKey },
  body: JSON.stringify(entry),
});
assert.equal((await sendMixed({ ...mixedIncome, amountMinor: "9999" })).status, 422);
const mixedReceipt = await sendMixed(mixedIncome);
assert.equal(mixedReceipt.status, 201, JSON.stringify(await mixedReceipt.clone().json()));
const mixedReceiptBody = await mixedReceipt.json();
assert.deepEqual(mixedReceiptBody.entry.payments, mixedIncome.payments);
const projectReport = await fetch(projectPath + "/report" + projectScope + "&from=" + yesterday + "&to=" + yesterday,
  { headers: { cookie: session } });
assert.equal(projectReport.status, 200);
const projectReportBody = await projectReport.json();
const { validateProjectReport } = await import("../public/expense-analysis.js" as string);
validateProjectReport(projectReportBody, {from:yesterday, to:yesterday, currency:projectReportBody.currency});
const reportedMixedIncome = projectReportBody.transactions.find((item: { id: string }) => item.id === mixedReceiptBody.entry.id);
assert.deepEqual(reportedMixedIncome.payments.map((payment: { method: string; amountMinor: string }) =>
  ({ method: payment.method, amountMinor: payment.amountMinor })), mixedIncome.payments.map(payment =>
  ({ method: payment.method, amountMinor: String(payment.amountMinor) })));
const close = { date: yesterday, openingCashMinor: "1000", countedCashMinor: "6950", lateReason: "Se cerró el día siguiente" };
assert.equal((await catalog("/cash-closure", "POST", { ...close, lateReason: "" })).status, 422);
const closeResponse = await catalog("/cash-closure", "POST", close);
assert.equal(closeResponse.status, 201, JSON.stringify(await closeResponse.clone().json()));
const { closure } = await closeResponse.json();
assert.equal(closure.expectedCashMinor, "7000");
assert.equal(closure.differenceMinor, "-50");
assert.equal(closure.cardNetMinor, "4000");
assert.equal(closure.isComplete, true);
assert.equal((await (await catalog("/cash-closure", "POST", close)).json()).closure.id, closure.id);
assert.equal((await catalog("/cash-closure", "POST", { ...close, countedCashMinor: "7000" })).status, 409);
const deniedJournal = await fetch(booksUrl + "/synthetic-other-home/entries?familyId=synthetic-other&from=" + yesterday + "&to=" + yesterday,
  { headers: { cookie: session } });
assert.equal(deniedJournal.status, 404);
const apiPost = (path: string, data: unknown, cookies?: string) => fetch(origin + "/api/v1/" + path, {
  method: "POST", headers: { origin, "content-type": "application/json", ...(cookies ? { cookie: cookies } : {}) },
  body: JSON.stringify(data),
});
const newInvite = await apiPost("invitations", { familyId: "synthetic-family", role: "reader" }, session);
assert.equal(newInvite.status, 201);
const invited = await newInvite.json();
const token = invited.path.split("=")[1];
assert.equal(invited.path.startsWith("/#invitation="), true);
const username = "reader-" + crypto.randomUUID();
const readerPassword = randomToken();
const began = await apiPost("invitations/enroll", { token, username, password: readerPassword });
assert.equal(began.status, 201);
const { enrollment, setupKey } = await began.json();
const inviteCode = await enrollmentCode(setupKey);
const confirmed = await apiPost("invitations/confirm", { enrollment, code: inviteCode });
assert.equal(confirmed.status, 201, JSON.stringify(await confirmed.clone().json()));
const readerSession = confirmed.headers.getSetCookie()[0].split(";")[0];
assert.equal((await fetch(archivedBooksUrl, { headers: { cookie: readerSession } })).status, 404);
assert.equal((await fetch(lockedProjectPath + lockedProjectScope, {
  method: "PATCH", headers: { cookie: readerSession, origin, "content-type": "application/json" },
  body: JSON.stringify({ archived: false }),
})).status, 404);

const { backupCodes } = await confirmed.json();
assert.equal(backupCodes.length, 8);
assert.equal((await apiPost("invitations/confirm", { enrollment, code: inviteCode })).status, 404);
assert.equal((await apiPost("invitations/enroll", { token, username: username + "x", password: readerPassword })).status, 404);
assert.equal((await apiPost("books", { ...draft, familyId: "synthetic-family" }, readerSession)).status, 404);
assert.equal((await apiPost("invitations", { familyId: "synthetic-family", role: "administrator" }, readerSession)).status, 404);

const recoveryStarted = await post("recovery", { username, backupCode: backupCodes[0], newPassword: randomToken() });
assert.equal(recoveryStarted.status, 201, JSON.stringify(await recoveryStarted.clone().json()));
const recovery = await recoveryStarted.json();
const newCode = await enrollmentCode(recovery.setupKey);
const recovered = await post("recovery/confirm", { recovery: recovery.recovery, code: newCode });
assert.equal(recovered.status, 200, JSON.stringify(await recovered.clone().json()));
assert.equal((await recovered.json()).backupCodes.length, 8);
assert.equal((await fetch(origin + "/api/v1/auth/me", { headers: { cookie: readerSession } })).status, 401);
assert.equal((await post("recovery/confirm", { recovery: recovery.recovery, code: newCode })).status, 401);
assert.equal((await post("recovery", { username, backupCode: backupCodes[1], newPassword: randomToken() })).status, 401);
const recoveredCookie = recovered.headers.getSetCookie()[0].split(";")[0];
assert.equal((await fetch(origin + "/api/v1/auth/me", { headers: { cookie: recoveredCookie } })).status, 200);
assert.equal((await fetch(origin + homeTemplatesPath, { headers: { cookie: recoveredCookie } })).status, 404);
assert.equal((await fetch(entitiesUrl, { headers: { cookie: recoveredCookie } })).status, 404);
assert.equal((await fetch(entityHistoryUrl, { headers: { cookie: recoveredCookie } })).status, 404);
const readerBooks = await (await fetch(booksUrl, { headers: { cookie: recoveredCookie } })).json();
assert.ok(readerBooks.books.every((book: { legalEntityId: string | null }) => book.legalEntityId === null));
const readerReport = await fetch(origin + "/api/v1/books/synthetic-home/report" + scope + "&from=" + yesterday + "&to=" + yesterday,
  { headers: { cookie: recoveredCookie } });
assert.equal(readerReport.status, 200);
const readerReportBody = await readerReport.json();
assert.equal(readerReportBody.currency, "USD");
assert.ok(readerReportBody.transactions.some((item: { note: string; signedMinor: string; payments: { method: string }[] }) =>
  item.note === "Compra de prueba" && item.signedMinor === "2599" && item.payments[0].method === "unspecified"));
assert.equal((await fetch(origin + homeTemplatesPath, { headers: { cookie: recoveredCookie } })).status, 404);
const cashierInvite = { familyId: "synthetic-family", role: "cashier",
  bookId: "synthetic-shop", accountIds: ["shop-cash", "shop-expense"] };
const foreignCashierInvite = await apiPost("invitations", { ...cashierInvite, familyId: "synthetic-other" }, session);
assert.equal(foreignCashierInvite.status, 422);
const unscopedInvite = await apiPost("invitations", { ...cashierInvite, accountIds: ["shop-cash", "test-expense"] }, session);
assert.equal(unscopedInvite.status, 422);
const directInvite = await apiPost("invitations", cashierInvite, session);
assert.equal(directInvite.status, 201);
// A family administrator can onboard project staff without granting household membership.
const adminLink = await apiPost("invitations", {familyId: cashierInvite.familyId, role: "administrator"}, session);
assert.equal(adminLink.status, 201);
const adminStarted = await apiPost("invitations/enroll", {
  token: (await adminLink.json()).path.split("=")[1], username: "admin-" + crypto.randomUUID(), password: randomToken(),
});
assert.equal(adminStarted.status, 201);
const adminSetup = await adminStarted.json();
const adminConfirmed = await apiPost("invitations/confirm", {
  enrollment: adminSetup.enrollment, code: await enrollmentCode(adminSetup.setupKey),
});
assert.equal(adminConfirmed.status, 201);
const adminCookie = adminConfirmed.headers.getSetCookie()[0].split(";")[0];
for (const role of ["reader","administrator"]) {
  assert.equal((await apiPost("invitations", {...cashierInvite,role}, adminCookie)).status, 404);
}
assert.equal((await apiPost("invitations", cashierInvite, recoveredCookie)).status, 422);
for (const invalid of [{familyId:"synthetic-other"},{bookId:"synthetic-home"},{accountIds:["shop-cash","test-expense"]}]) {
  assert.equal((await apiPost("invitations", {...cashierInvite,...invalid}, adminCookie)).status, 422);
}
const adminCashierLink = await apiPost("invitations", cashierInvite, adminCookie);
assert.equal(adminCashierLink.status, 201);
const directToken = (await adminCashierLink.json()).path.split("=")[1];
const directStarted = await apiPost("invitations/enroll", { token: directToken,
  username: "cashier-" + crypto.randomUUID(), password: randomToken() });
assert.equal(directStarted.status, 201);
const directSetup = await directStarted.json();
const directConfirm = await apiPost("invitations/confirm", {
  enrollment: directSetup.enrollment, code: await enrollmentCode(directSetup.setupKey),
});
assert.equal(directConfirm.status, 201, JSON.stringify(await directConfirm.clone().json()));
const directCookie = directConfirm.headers.getSetCookie()[0].split(";")[0];
assert.equal((await apiPost("invitations", cashierInvite, directCookie)).status, 422);
assert.equal((await apiPost("invitations/enroll", {token: directToken,
  username: "other-" + crypto.randomUUID(), password: randomToken()})).status, 404);
const directRead = (path: string) => fetch(origin + "/api/v1/" + path, { headers: { cookie: directCookie } });
assert.deepEqual((await (await directRead("books")).json()).books.map((book: { id: string }) => book.id),
  ["synthetic-shop"]);
assert.deepEqual((await (await directRead("books/synthetic-shop/accounts" + scope)).json()).accounts
  .map((account: { id: string }) => account.id), ["shop-cash", "shop-expense"]);
assert.equal((await directRead("books/synthetic-shop/accounts" + scope + "&includeArchived=true")).status, 404);
assert.equal((await directRead("books/synthetic-shop/summary" + range)).status, 404);
assert.equal((await directRead("books/synthetic-shop/report" + range)).status, 404);
assert.equal((await directRead("books/synthetic-shop/cash-closure" + scope + "&date=" + yesterday)).status, 404);
assert.equal((await directRead("books/synthetic-home/accounts" + scope)).status, 404);
assert.equal((await apiPost("invitations", { familyId: "synthetic-family", role: "reader" }, directCookie)).status, 404);
const newFamilyKey=crypto.randomUUID();
const familyDraft={name:"Familia local independiente",currency:"PEN",timeZone:"America/Lima",sourceFamilyId:"synthetic-family"};
const createFamily=(cookie:string, body:unknown=familyDraft,key=newFamilyKey)=>fetch(origin+"/api/v1/families",{
  method:"POST",headers:{origin,cookie,"content-type":"application/json","idempotency-key":key},body:JSON.stringify(body),
});
assert.equal((await createFamily(directCookie)).status,404);
assert.equal((await createFamily(session,{...familyDraft,sourceFamilyId:"synthetic-other"})).status,404);
assert.equal((await createFamily(session,{...familyDraft,timeZone:"Bad/Timezone"})).status,400);
assert.equal((await createFamily(session,{...familyDraft,currency:"BAD"})).status,400);
const [firstCreation,secondCreation]=await Promise.all([createFamily(session),createFamily(session)]);
assert.equal(firstCreation.status,201,JSON.stringify(await firstCreation.clone().json()));
assert.equal(secondCreation.status,201);
const {book:home}=await firstCreation.json();
assert.deepEqual((await secondCreation.json()).book,home);
assert.equal(home.currency,"PEN");
assert.equal(home.kind,"household");
assert.equal((await createFamily(session,{...familyDraft,currency:"USD"})).status,409);
const freshAccounts="books/"+home.id+"/accounts?familyId="+home.familyId;
assert.equal((await directRead(freshAccounts)).status,404);
const ownAccounts=await fetch(origin+"/api/v1/"+freshAccounts,{headers:{cookie:session}});
assert.equal(ownAccounts.status,200);
assert.deepEqual((await ownAccounts.json()).accounts,[]);
const grantRoute = "books/synthetic-shop/cashiers?familyId=synthetic-family";
const granted = await apiPost(grantRoute, { username: "caja-piloto", accountIds: ["shop-cash", "shop-expense"] }, adminCookie);
assert.equal((await fetch(origin+"/api/v1/"+grantRoute,{headers:{cookie:adminCookie}})).status,200);
assert.equal((await fetch(origin+"/api/v1/"+grantRoute,{headers:{cookie:recoveredCookie}})).status,404);
assert.equal(granted.status, 201, JSON.stringify(await granted.clone().json()));
const { grant } = await granted.json();
const listGrants = async () => {
  const response = await fetch(origin+"/api/v1/"+grantRoute,{headers:{cookie:session}});
  assert.equal(response.status,200);
  return (await response.json()).grants as {id:string;username:string;accounts:{id:string}[]}[];
};
const grantedScope=(await listGrants()).find(item=>item.id===grant.id);
assert.equal(grantedScope?.username,"caja-piloto");
assert.deepEqual(grantedScope.accounts.map(item=>item.id).sort(),["shop-cash","shop-expense"]);
assert.equal((await directRead(grantRoute)).status,404);
assert.equal((await fetch(booksUrl+"/synthetic-home/cashiers"+scope,{headers:{cookie:session}})).status,404);
const cashierCode = await totpAt(Uint8Array.from(Buffer.from(totpHex, "hex")), Math.floor(Date.now() / 30_000));
const cashierLogin = await post("login", { username: "caja-piloto", password, code: cashierCode, trust: true, deviceName: "Teléfono de caja" });
assert.equal(cashierLogin.status, 200, JSON.stringify(await cashierLogin.clone().json()));
const cashierSession = cashierLogin.headers.getSetCookie()[0].split(";")[0];
const cashierRead = (path: string) => fetch(origin + "/api/v1/" + path, { headers: { cookie: cashierSession } });
for (const resource of ["inventory","outlook","plans","obligations","budgets","suppliers","calendar"]) {
  assert.equal((await cashierRead("books/synthetic-shop/"+resource+scope+"&month=2026-01")).status,404);
}
assert.equal((await apiPost("books/synthetic-shop/notes"+scope,
  {kind:"note",body:"test",date:yesterday},cashierSession)).status,404);
const cashierBooks = await cashierRead("books");
assert.ok((await cashierBooks.clone().json()).books.every((item:{familyName:string|null})=>item.familyName===null));
assert.deepEqual((await cashierBooks.json()).books.map((book: { id: string }) => book.id), ["synthetic-shop"]);
const cashierAccounts = await cashierRead("books/synthetic-shop/accounts?familyId=synthetic-family");
assert.deepEqual((await cashierAccounts.json()).accounts.map((account: { id: string }) => account.id),
  ["shop-cash", "shop-expense"]);
assert.equal((await cashierRead("books/synthetic-shop/summary" + range)).status, 404);
assert.equal((await cashierRead("books/synthetic-shop/report" + range)).status, 404);
assert.equal((await cashierRead("books/synthetic-shop/notifications" + scope)).status, 404);
assert.equal((await cashierRead("books/synthetic-home/accounts?familyId=synthetic-family")).status, 404);
const capture = (categoryAccountId: string, kind: string, currency = "USD") => fetch(origin + "/api/v1/books/synthetic-shop/entries" + scope, {
  method: "POST", headers: { origin, cookie: cashierSession, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
  body: JSON.stringify({ ...lateEntry, cashAccountId: "shop-cash", categoryAccountId, kind, currency }),
});
assert.equal((await capture("shop-income", "income")).status, 422);
assert.equal((await capture("shop-expense", "expense", "PEN")).status, 400);
assert.equal((await capture("shop-expense", "expense")).status, 201);
const captureScoped = (cookie: string, amountMinor: string) =>
  fetch(origin + "/api/v1/books/synthetic-shop/entries" + scope, {
    method: "POST",
    headers: { origin, cookie, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
    body: JSON.stringify({ ...lateEntry, kind: "expense", cashAccountId: "shop-cash", categoryAccountId: "shop-expense",
      amountMinor, payments: [{ accountId: "shop-cash", method: "cash", amountMinor }] }),
  });
assert.equal((await captureScoped(directCookie, "150")).status, 201);
assert.equal((await captureScoped(cashierSession, "250")).status, 201);
const shift = await apiPost("books/synthetic-shop/cash-closure" + scope,
  { date: yesterday, openingCashMinor: "1000", countedCashMinor: "850", lateReason: "Prueba de caja propia", note:"Nota exclusiva del recibo" }, directCookie);
assert.equal(shift.status, 201, JSON.stringify(await shift.clone().json()));
const shiftReceipt = (await shift.json()).closure;
assert.equal(shiftReceipt.cashNetMinor, "-150");
assert.equal(shiftReceipt.differenceMinor, "0");
assert.equal(shiftReceipt.unspecifiedCount, 0);
const otherShift = await cashierRead("books/synthetic-shop/cash-closure" + scope + "&date=" + yesterday);
assert.equal(otherShift.status, 404);
await new Promise(resolve => setTimeout(resolve, 10));
assert.equal((await captureScoped(directCookie, "15")).status, 201);
const immutableShift = (await (await directRead("books/synthetic-shop/cash-closure" + scope + "&date=" + yesterday)).json()).closure;
assert.equal(immutableShift.cashNetMinor, "-150");
assert.equal(immutableShift.laterEntries, 1);
const shiftPath="books/synthetic-shop/cash-closure"+scope+"&date="+yesterday;
const managerShiftRead=(path:string)=>fetch(origin+"/api/v1/"+path,{headers:{cookie:session}});
assert.equal((await directRead(shiftPath+"&shifts=1")).status,404);
assert.equal((await cashierRead(shiftPath+"&shiftId="+shiftReceipt.id)).status,404);
const staffShifts=await (await managerShiftRead(shiftPath+"&shifts=1")).json();
assert.equal(staffShifts.shifts[0].id,shiftReceipt.id);
assert.equal(staffShifts.shifts[0].late,true);
const staffReceipt=await (await managerShiftRead(shiftPath+"&shiftId="+shiftReceipt.id)).json();
assert.equal(staffReceipt.closure.note,"Nota exclusiva del recibo");
assert.equal(staffReceipt.closure.laterEntries,1);
const closingNotices=await (await managerShiftRead("books/synthetic-shop/notifications"+scope)).json();
assert.ok(closingNotices.notifications.some((n:{kind:string;closureId:string})=>n.kind==="late_closure" && n.closureId===shiftReceipt.id));
assert.ok(!JSON.stringify(closingNotices).includes("Nota exclusiva del recibo"));

const cashierExpenseResponse = await captureScoped(cashierSession, "175");
assert.equal(cashierExpenseResponse.status, 201);
const { entry: cashierExpense } = await cashierExpenseResponse.json();
const cashierReverse = await fetch(origin + "/api/v1/books/synthetic-shop/entries/" + cashierExpense.id + "/reverse" + scope, {
  method: "POST", headers: { origin, cookie: cashierSession, "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
  body: JSON.stringify({ effectiveDate: yesterday, reason: "Corrección no autorizada" }),
});
assert.equal(cashierReverse.status, 404);
assert.equal((await cashierRead("books/synthetic-shop/transfers" + scope)).status, 404);
assert.equal((await cashierRead("books/synthetic-shop/accounts/shop-cash/reconciliations" + scope)).status, 404);

const cutScope = scope + "&accountId=shop-cash";
const activityResponse = await apiPost("books/synthetic-shop/cash-activity" + cutScope + "&date=" + yesterday,
  { count: 6, revision: 0, detail: "Nota sintética excluida del archivo", reason: "Conteo histórico de prueba" }, cashierSession);
assert.equal(activityResponse.status, 201, JSON.stringify(await activityResponse.clone().json()));
const individualClose = await apiPost("books/synthetic-shop/cash-closure" + cutScope,
  { date: yesterday, openingCashMinor: "1000", countedCashMinor: "410", lateReason: "Arqueo individual de prueba" }, cashierSession);
assert.equal(individualClose.status, 201, JSON.stringify(await individualClose.clone().json()));
const cashCutReportPath = "books/synthetic-shop/cash-cut-report" + cutScope + "&from=" + yesterday + "&to=" + yesterday;
const cashCutResponse = await cashierRead(cashCutReportPath);
assert.equal(cashCutResponse.status, 200, JSON.stringify(await cashCutResponse.clone().json()));
const cashCut = await cashCutResponse.json();
assert.equal(cashCut.account, "Efectivo de caja");
assert.equal(cashCut.days[0].attentions, 6);
assert.equal(cashCut.days[0].expected, "410");
assert.equal(cashCut.days[0].difference, "0");
assert.equal(cashCut.days[0].incomplete, 1);
assert.doesNotMatch(JSON.stringify(cashCut), /Nota sintética excluida/);
assert.equal((await cashierRead(cashCutReportPath.replace("shop-cash", "shop-expense"))).status, 404);

const transferUrl = projectPath + "/transfers" + projectScope;
const transferData = { effectiveDate: yesterday, currency: "USD", amountMinor: "250",
  fromAccountId: cashAccount, toAccountId: cardAccount, note: "Depósito de caja",
  lateReason: "Registrado al conciliar el corte" };
const transferKey = crypto.randomUUID();
const postTransfer = (data: unknown, key = transferKey) => fetch(transferUrl, { method: "POST",
  headers: { origin, cookie: session, "content-type": "application/json", "idempotency-key": key },
  body: JSON.stringify(data),
});
const [transferResponse, transferRetry] = await Promise.all([postTransfer(transferData), postTransfer(transferData)]);
assert.equal(transferResponse.status, 201, JSON.stringify(await transferResponse.clone().json()));
const transferReceipt = (await transferResponse.json()).transfer;
assert.equal(transferReceipt.amountMinor, "250");
assert.equal(transferRetry.status, 201);
assert.equal((await transferRetry.json()).transfer.id, transferReceipt.id);
assert.equal((await postTransfer({ ...transferData, amountMinor: "251" })).status, 409);
const transferList = await fetch(transferUrl + "&from=" + yesterday + "&to=" + yesterday, { headers: { cookie: session } });
assert.equal(transferList.status, 200);
assert.equal((await transferList.json()).transfers.length, 1);
assert.equal((await postTransfer({ ...transferData, fromAccountId: "test-cash" }, crypto.randomUUID())).status, 422);

const reconciliationUrl = projectPath + "/accounts/" + cardAccount + "/reconciliations" + projectScope;
const reconciliationData = { periodStart: yesterday, periodEnd: yesterday,
  statementOpeningMinor: "1000", statementClosingMinor: "5250", note: "Estado de cuenta de prueba" };
const reconciliationKey = crypto.randomUUID();
const postReconciliation = (data: unknown, key = reconciliationKey) => fetch(reconciliationUrl, { method: "POST",
  headers: { origin, cookie: session, "content-type": "application/json", "idempotency-key": key },
  body: JSON.stringify(data),
});
const reconciliationResponse = await postReconciliation(reconciliationData);
assert.equal(reconciliationResponse.status, 201, JSON.stringify(await reconciliationResponse.clone().json()));
const firstReconciliation = (await reconciliationResponse.json()).reconciliation;
assert.equal(firstReconciliation.ledgerNetMinor, "4250");
assert.equal(firstReconciliation.varianceMinor, "0");
assert.equal((await postReconciliation(reconciliationData)).status, 201);
assert.equal((await postReconciliation({ ...reconciliationData, statementClosingMinor: "5251" })).status, 409);
const postLaterTransfer = await postTransfer({ ...transferData, amountMinor: "50", fromAccountId: cardAccount,
  toAccountId: cashAccount, lateReason: "Apareció un depósito tardío" }, crypto.randomUUID());
assert.equal(postLaterTransfer.status, 201);
const reconciliationHistory = await fetch(reconciliationUrl, { headers: { cookie: session } });
const [storedReconciliation] = (await reconciliationHistory.json()).reconciliations;
assert.equal(storedReconciliation.id, firstReconciliation.id);
assert.equal(storedReconciliation.laterMovements, 1);

const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Guayaquil" }).format(new Date());
const reverseUrl = base + "entries/" + recorded.id + "/reverse" + scope;
const summaryRange = scope + "&from=" + yesterday + "&to=" + today;
const summaryBeforeReversal = await (await fetch(base + "summary" + summaryRange, { headers: { cookie: session } })).json();
const reverseData = { effectiveDate: today, reason: "El gasto se registró por duplicado" };
const reverseKey = crypto.randomUUID();
const reverseRequest = (data: unknown, key = reverseKey) => fetch(reverseUrl, { method: "POST",
  headers: { origin, cookie: session, "content-type": "application/json", "idempotency-key": key },
  body: JSON.stringify(data),
});
const [reversalResponse, reversalRetry] = await Promise.all([reverseRequest(reverseData), reverseRequest(reverseData)]);
assert.equal(reversalResponse.status, 201, JSON.stringify(await reversalResponse.clone().json()));
const reversalReceipt = (await reversalResponse.json()).entry;
assert.equal(reversalReceipt.reversalOfEntryId, recorded.id);
assert.equal(reversalReceipt.kind, "income");
assert.equal(reversalRetry.status, 201);
assert.equal((await reversalRetry.json()).entry.id, reversalReceipt.id);
assert.equal((await reverseRequest(reverseData, crypto.randomUUID())).status, 409);
const entriesAfterReversal = await fetch(base + "entries" + scope + "&from=" + yesterday + "&to=" + today,
  { headers: { cookie: session } });
const visibleEntries = (await entriesAfterReversal.json()).entries;
assert.equal(visibleEntries.find((item: { id: string }) => item.id === recorded.id).reversedByEntryId, reversalReceipt.id);
assert.equal(visibleEntries.find((item: { id: string }) => item.id === reversalReceipt.id).reversalOfEntryId, recorded.id);
const summaryAfterReversal = await (await fetch(base + "summary" + summaryRange, { headers: { cookie: session } })).json();
assert.equal(BigInt(summaryAfterReversal.expenseMinor), BigInt(summaryBeforeReversal.expenseMinor) - BigInt(recorded.amountMinor));
assert.equal(summaryAfterReversal.incomeMinor, summaryBeforeReversal.incomeMinor);
const reportResponse = await fetch(base + "report" + summaryRange, { headers: { cookie: session } });
assert.equal(reportResponse.status, 200);
const report = await reportResponse.json();
validateProjectReport(report, {from:yesterday, to:today, currency:"USD"});
assert.equal(report.incomeMinor, summaryAfterReversal.incomeMinor);
assert.equal(report.expenseMinor, summaryAfterReversal.expenseMinor);
assert.equal(report.netMinor, summaryAfterReversal.netMinor);
assert.ok(report.categories.some((category: { accountId: string; entryCount: string }) =>
  category.accountId === "test-expense" && Number(category.entryCount) >= 2));
const reportedOriginal = report.transactions.find((item: { id: string }) => item.id === recorded.id);
const reportedReversal = report.transactions.find((item: { id: string }) => item.id === reversalReceipt.id);
assert.equal(reportedOriginal.signedMinor, "2599");
assert.equal(reportedOriginal.isReversed, true);
assert.equal(reportedReversal.signedMinor, "-2599");
assert.equal(reportedReversal.isReversal, true);
assert.equal(reportedReversal.reversalReason, reverseData.reason);
assert.ok(reportedReversal.payments.every((payment: { signedMinor: string }) => payment.signedMinor.startsWith("-")));
const detailTotals = report.transactions.reduce((sum: { income: bigint; expense: bigint }, item: { kind: string; signedMinor: string }) => {
  sum[item.kind as "income" | "expense"] += BigInt(item.signedMinor);
  return sum;
}, { income: 0n, expense: 0n });
assert.equal(detailTotals.income.toString(), report.incomeMinor);
assert.equal(detailTotals.expense.toString(), report.expenseMinor);
const importRoute = "books/synthetic-home/imports";
const importScope = "?familyId=synthetic-family";
const importRows = [{ date: yesterday, kind: "expense", amount: "12,34", currency: "USD", cash_account: "Efectivo",
  category: "Gastos", payment_method: "cash", note: "Importación histórica piloto " + testSuffix,
  late_reason: "Carga histórica de prueba" }];
assert.equal((await apiPost(importRoute + "/preview" + importScope, { rows: importRows }, recoveredCookie)).status, 404);
assert.equal((await cashierRead(importRoute + importScope)).status, 404);
const invalidImport = await apiPost(importRoute + "/preview" + importScope, { rows: [{ ...importRows[0], amount: "1.234,56", category: "No existe" }] }, session);
assert.equal(invalidImport.status, 422);
assert.ok((await invalidImport.json()).errors.length >= 2);
const previewResponse = await apiPost(importRoute + "/preview" + importScope, { rows: importRows }, session);
assert.equal(previewResponse.status, 200, JSON.stringify(await previewResponse.clone().json()));
const importPreview = await previewResponse.json();
assert.equal(importPreview.rows[0].amountMinor, "1234");
assert.equal(importPreview.rows[0].rowNumber, 1);
const previewRetry = await apiPost(importRoute + "/preview" + importScope, { rows: importRows }, session);
assert.equal((await previewRetry.json()).batchId, importPreview.batchId);
const commitImport = () => apiPost(importRoute + "/" + importPreview.batchId + "/commit" + importScope, { rows: importRows }, session);
assert.equal((await apiPost(importRoute + "/" + importPreview.batchId + "/commit" + importScope,
  { rows: [{ ...importRows[0], note: "Archivo alterado" }] }, session)).status, 409);
const imported = await commitImport();
assert.equal(imported.status, 201, JSON.stringify(await imported.clone().json()));
assert.equal((await imported.json()).importedCount, 1);
const importRetry = await commitImport();
assert.equal(importRetry.status, 200);
assert.equal((await importRetry.json()).alreadyApplied, true);
const importedReport = await fetch(origin + "/api/v1/books/synthetic-home/report" + scope + "&from=" + yesterday + "&to=" + yesterday,
  { headers: { cookie: session } });
assert.equal(importedReport.status, 200);
const importedReportBody = await importedReport.json();
validateProjectReport(importedReportBody, {from:yesterday, to:yesterday, currency:"USD"});
const importedTransaction = importedReportBody.transactions.find((item: { note: string }) => item.note === importRows[0].note);
assert.ok(importedTransaction);
assert.equal(importedTransaction.signedMinor, "1234");
assert.equal(importedTransaction.importBatchId, importPreview.batchId);
assert.equal(importedTransaction.importRowNumber, 1);
const importHistory = await fetch(origin + "/api/v1/" + importRoute + importScope, { headers: { cookie: session } });
assert.equal(importHistory.status, 200);
const savedImport = (await importHistory.json()).imports.find((item: { id: string }) => item.id === importPreview.batchId);
assert.equal(savedImport.status, "applied");
assert.equal(savedImport.rowCount, 1);
assert.equal(savedImport.createdBy, "piloto");
assert.equal(savedImport.appliedBy, "piloto");
const pendingRows = Array.from({ length: 11 }, (_, index) => [{ ...importRows[0],
  note: `Vista previa pendiente ${testSuffix}-${index}` }]);
const pendingResponses = await Promise.all(pendingRows.map(async (rows, index) => ({ index,
  response: await apiPost(importRoute + "/preview" + importScope, { rows }, session) })));
assert.equal(pendingResponses.filter(item => item.response.status === 200).length, 10);
assert.equal(pendingResponses.filter(item => item.response.status === 429).length, 1);
const firstPending = pendingResponses.find(item => item.response.status === 200)!;
const firstPendingBody = await firstPending.response.json();
const repeatedPending = await apiPost(importRoute + "/preview" + importScope, { rows: pendingRows[firstPending.index] }, session);
assert.equal(repeatedPending.status, 200);
assert.equal((await repeatedPending.json()).batchId, firstPendingBody.batchId);
const fullPreviewLimit = await apiPost(importRoute + "/preview" + importScope,
  { rows: [{ ...importRows[0], note: "Onceava vista previa " + testSuffix }] }, session);
assert.equal(fullPreviewLimit.status, 429);
assert.equal((await fullPreviewLimit.json()).code, "IMPORT_PREVIEW_LIMIT");

const management = "device-management?familyId=synthetic-family";
assert.equal((await apiPost(management, { username: "piloto" }, recoveredCookie)).status, 422);
const familyDevices = await fetch(origin + "/api/v1/" + management, { headers: { cookie: session } });
const { devices: supervised } = await familyDevices.json();
const cashierDevice = supervised.find((item: { label: string }) => item.label === "Teléfono de caja");
assert.ok(cashierDevice);
const locked = await fetch(origin + "/api/v1/device-management/" + cashierDevice.id + scope, {
  method: "DELETE", headers: { origin, cookie: session },
});
assert.equal(locked.status, 200);
assert.equal((await cashierRead("auth/me")).status, 401);
const cashierLink = await apiPost(management, { username: "caja-piloto" }, session);
assert.equal(cashierLink.status, 201);
const cashierReset = await cashierLink.json();
assert.match(cashierReset.path, /^\/#device-recovery=/);
const cashierRecovery = await post("recovery", { username: "caja-piloto", currentPassword: password,
  backupCode: cashierReset.path.split("=")[1] });
assert.equal(cashierRecovery.status, 201);
const cashierSetup = await cashierRecovery.json();
const cashierRecovered = await post("recovery/confirm", { recovery: cashierSetup.recovery,
  code: await enrollmentCode(cashierSetup.setupKey), deviceName: "Caja de reemplazo" });
assert.equal(cashierRecovered.status, 200);
const cashierReplacement = cashierRecovered.headers.getSetCookie()[0].split(";")[0];
const restoredCashierBooks = await fetch(booksUrl, { headers: { cookie: cashierReplacement } });
assert.deepEqual((await restoredCashierBooks.json()).books.map((book: { id: string }) => book.id), ["synthetic-shop"]);
const peerLink = await apiPost(management, { username: "titular-piloto" }, session);
assert.equal(peerLink.status, 201);
const peerToken = (await peerLink.json()).path.split("=")[1];
assert.equal((await post("recovery", { username: "titular-piloto", currentPassword: "wrong", backupCode: peerToken })).status, 401);
const peerRecovery = await post("recovery", { username: "titular-piloto", currentPassword: password, backupCode: peerToken });
assert.equal(peerRecovery.status, 201, JSON.stringify(await peerRecovery.clone().json()));
const peerSetup = await peerRecovery.json();
const peerResult = await post("recovery/confirm", { recovery: peerSetup.recovery, code: await enrollmentCode(peerSetup.setupKey), deviceName: "Teléfono nuevo del titular" });
assert.equal(peerResult.status, 200, JSON.stringify(await peerResult.clone().json()));
assert.equal((await post("recovery", { username: "titular-piloto", currentPassword: password, backupCode: peerToken })).status, 401);
const peerCookie = peerResult.headers.getSetCookie()[0].split(";")[0];
assert.equal((await fetch(origin + "/api/v1/auth/me", { headers: { cookie: peerCookie } })).status, 200);
assert.equal((await apiPost(management, { username: "piloto" }, peerCookie)).status, 201);
const revoked = await fetch(origin + "/api/v1/books/synthetic-shop/cashiers/" + grant.id + scope, {
  method: "DELETE", headers: { origin, cookie: adminCookie },
});
assert.equal(revoked.status, 200);
assert.ok(!(await listGrants()).some(item=>item.id===grant.id));
assert.equal((await capture("shop-expense", "expense")).status, 401);
assert.deepEqual((await (await fetch(booksUrl, { headers: { cookie: cashierReplacement } })).json()).books, []);
assert.equal((await fetch(origin + "/api/v1/" + cashCutReportPath,
  { headers: { cookie: cashierReplacement } })).status, 404);
await checkTelegramJournal(origin,session);
assert.equal((await post("logout", {}, session)).status, 200);
assert.equal((await fetch(origin + "/api/v1/auth/me", { headers: { cookie: session } })).status, 401);
const resumed = await post("login", { username: "piloto", password }, device);
assert.equal(resumed.status, 200);
const renewedSession = resumed.headers.getSetCookie()[0].split(";")[0];
const deviceUrl = origin + "/api/v1/auth/devices";
const trustedList = await fetch(deviceUrl, { headers: { cookie: renewedSession } });
const { devices } = await trustedList.json();
const currentDevice = devices.find((item: { label: string }) => item.label === "Teléfono de prueba");
assert.ok(currentDevice);
assert.equal((await fetch(deviceUrl + "/" + currentDevice.id, { method: "DELETE", headers: { cookie: renewedSession, origin } })).status, 200);
assert.equal((await post("login", { username: "piloto", password }, device)).status, 403);
assert.equal((await fetch(origin + "/api/v1/auth/me", { headers: { cookie: renewedSession } })).status, 401);
console.log("Prueba local verificada: autenticación, MFA, aislamiento por familia/proyecto, titulares auditados, rubros sugeridos opcionales e idempotentes, importación CSV histórica auditada e idempotente, bloqueos históricos, archivo/reactivación, caja, pagos mixtos, cierres, reversos, transferencias, conciliación, informes y reportes de corte por caja.");
