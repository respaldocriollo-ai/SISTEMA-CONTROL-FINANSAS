export interface DiagnosticEvent {
  code: string;
  requestId: string;
  version: string;
  method: string;
  route: string;
  durationMs: number;
}

/** Keep only the API module in technical logs; never persist resource IDs or query data. */
export function diagnosticEvent(input: {
  code: string;
  requestId: string;
  version: string;
  method: string;
  url: string;
  durationMs: number;
}): DiagnosticEvent {
  const segments = new URL(input.url).pathname.split("/").filter(Boolean);
  const route = segments[0] === "api" ? `/${segments.slice(0, 3).join("/")}` : "/non-api";
  return {
    code: input.code,
    requestId: input.requestId,
    version: input.version,
    method: input.method.slice(0, 12),
    route,
    durationMs: Math.max(0, Math.round(input.durationMs)),
  };
}
