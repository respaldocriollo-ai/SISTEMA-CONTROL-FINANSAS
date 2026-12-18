export class InputError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status = 400) {
    super(code);
    this.code = code;
    this.status = status;
  }
}

export async function readJsonObject(request: Request, maximum = 2048): Promise<Record<string, unknown>> {
  if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json") {
    throw new InputError("INVALID_INPUT");
  }
  const reader = request.body?.getReader();
  if (!reader) throw new InputError("INVALID_INPUT");
  const payload = new Uint8Array(maximum);
  let length = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if (length + chunk.value.length > maximum) {
      await reader.cancel();
      throw new InputError("INPUT_TOO_LARGE", 413);
    }
    payload.set(chunk.value, length);
    length += chunk.value.length;
  }
  try {
    const body = JSON.parse(new TextDecoder().decode(payload.subarray(0, length)));
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error();
    return body;
  } catch {
    throw new InputError("INVALID_INPUT");
  }
}
