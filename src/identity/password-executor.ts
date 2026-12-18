import { pbkdf2 } from "@noble/hashes/pbkdf2.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, hexToBytes } from "@noble/hashes/utils.js";
import { readJsonObject } from "../http.ts";

const saltPattern = /^[a-f0-9]{64}$/;
const verifierPattern = /^[a-f0-9]{64}:[a-f0-9]{64}$/;

export interface PasswordExecutorBinding {
  idFromName(name: string): unknown;
  get(id: unknown): { fetch(request: Request): Promise<Response> };
}

// Only reachable through the Worker binding. No password or derived key is written to storage.
export class PasswordExecutor {
  async fetch(request: Request): Promise<Response> {
    if (request.method !== "POST") return new Response(null, { status: 405 });
    const { password, salt } = await readJsonObject(request);
    if (typeof password !== "string" || password.length < 1 || password.length > 256 ||
        typeof salt !== "string" || !saltPattern.test(salt)) {
      return new Response(null, { status: 400 });
    }
    const derived = pbkdf2(sha256, password, hexToBytes(salt), { c: 600_000, dkLen: 32 });
    return Response.json({ verifier: salt + ":" + bytesToHex(derived) });
  }
}

export async function deriveWithExecutor(
  binding: PasswordExecutorBinding, password: string, salt: string,
): Promise<string> {
  // Spread independent salts over a bounded number of instances.
  const id = binding.idFromName("pbkdf2-v1-" + salt[0]);
  const response = await binding.get(id).fetch(new Request("https://password.internal/derive", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ password, salt }),
  }));
  if (!response.ok) throw new Error("PASSWORD_EXECUTOR_FAILED");
  const { verifier } = await response.json() as { verifier?: string };
  if (typeof verifier !== "string" || !verifierPattern.test(verifier) || !verifier.startsWith(salt + ":")) {
    throw new Error("PASSWORD_EXECUTOR_FAILED");
  }
  return verifier;
}
