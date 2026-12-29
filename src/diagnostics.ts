export interface DiagnosticEvent {
  code: string;
  requestId: string;
  version: string;
  method: string;
  route: string;
  durationMs: number;
}

const apiModules = new Set(["telegram", "auth", "books", "device-management", "device-delegations", "families", "health", "platform","invitations", "reports"]);
const bookOperations = new Set([
  "notifications", "category-templates", "legal-entity-events", "cash-activity", "invoice-deliveries","invoice-matches","invoice-portfolio","invoice-inbox", "trial-balance", "telegram", "accounts", "cashiers", "inventory", "finance", "outlook", "obligations", "plans", "fees","budgets", "calendar", "notes", "suppliers", "reception", "cash-closure", "cash-cut-report", "entries", "imports", "report", "summary", "transfers",
]);

/** Use fixed route templates in technical logs to omit resource IDs and query data. */
export function diagnosticEvent(input: {
  code: string;
  requestId: string;
  version: string;
  method: string;
  url: string;
  durationMs: number;
}): DiagnosticEvent {
  const segments = new URL(input.url).pathname.split("/").filter(Boolean);
  let module = "/non-api";
  if (segments[0] === "api") {
    module = segments[1] === "v1" && apiModules.has(segments[2]) ? `/api/v1/${segments[2]}` : "/api/unknown";
  }
  const operation = segments[4];
  const fiscal = module === "/api/v1/families" && operation === "legal-entities" && ["fiscal-workpaper","fiscal-profile","fiscal-filings"].includes(segments[6]);
  const statement = module === "/api/v1/books" && operation === "accounts" && segments[6] === "statement";
  const events = module === "/api/v1/books" && operation === "finance" && segments[5] === "contracts" && segments[7] === "events";
  const route = new URL(input.url).pathname === "/api/v1/integrations/invoices/v1" ? "/api/v1/integrations/invoices/v1" : statement ? "/api/v1/books/:bookId/accounts/:accountId/statement"
    : events ? "/api/v1/books/:bookId/finance/contracts/:contractId/events"
    : fiscal ? "/api/v1/families/:familyId/legal-entities/:entityId/"+segments[6] : module === "/api/v1/books" && bookOperations.has(operation)
    ? `${module}/:bookId/${operation}`
    : module === "/api/v1/reports" && segments[3] === "summary"
      ? "/api/v1/reports/summary"
      : module;
  return {
    code: input.code,
    requestId: input.requestId,
    version: input.version,
    method: input.method.slice(0, 12),
    route,
    durationMs: Math.max(0, Math.round(input.durationMs)),
  };
}
