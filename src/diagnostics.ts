export interface DiagnosticEvent {
  code: string;
  requestId: string;
  version: string;
  method: string;
  route: string;
  durationMs: number;
}

const apiModules = new Set(["telegram", "auth", "books", "device-management", "families", "health", "invitations", "reports"]);
const bookOperations = new Set([
  "invoice-portfolio","invoice-inbox", "trial-balance", "telegram", "accounts", "cashiers", "inventory", "finance", "outlook", "obligations", "plans", "budgets", "calendar", "notes", "suppliers", "cash-closure", "cash-cut-report", "entries", "imports", "report", "summary", "transfers",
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
  const fiscal = module === "/api/v1/families" && operation === "legal-entities" && segments[6] === "fiscal-workpaper";
  const route = fiscal ? "/api/v1/families/:familyId/legal-entities/:entityId/fiscal-workpaper" : module === "/api/v1/books" && bookOperations.has(operation)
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
