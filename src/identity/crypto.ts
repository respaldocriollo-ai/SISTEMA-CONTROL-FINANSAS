import { deriveWithExecutor, type PasswordExecutorBinding } from "./password-executor.ts";
const encoder = new TextEncoder();
const iterations = 600_000;

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}

function unhex(value: string): Uint8Array<ArrayBuffer> {
  if (!/^(?:[0-9a-f]{2})+$/.test(value)) throw new Error("INVALID_HEX");
  return Uint8Array.from(value.match(/../g)!, pair => Number.parseInt(pair, 16));
}

export function randomToken(): string {
  return hex(crypto.getRandomValues(new Uint8Array(32)));
}

export async function tokenHash(token: string): Promise<string> {
  return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(token))));
}

function equal(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

export async function passwordVerifier(password: string, salt = randomToken(), executor?: PasswordExecutorBinding): Promise<string> {
  if (executor) return deriveWithExecutor(executor, password, salt);
  const key = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: unhex(salt), iterations }, key, 256,
  );
  return salt + ":" + hex(new Uint8Array(bits));
}

export async function verifyPassword(password: string, verifier: string, executor?: PasswordExecutorBinding): Promise<boolean> {
  const [salt] = verifier.split(":");
  return equal(await passwordVerifier(password, salt, executor), verifier);
}

async function encryptionKey(secret: string): Promise<CryptoKey> {
  if (!/^[a-f0-9]{64}$/.test(secret)) throw new Error("INVALID_ENCRYPTION_KEY");
  return crypto.subtle.importKey("raw", unhex(secret), "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function encryptTotp(secret: Uint8Array<ArrayBuffer>, key: string, userId: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(userId) }, await encryptionKey(key), secret,
  );
  return hex(iv) + ":" + hex(new Uint8Array(ciphertext));
}

export async function decryptTotp(value: string, key: string, userId: string): Promise<Uint8Array<ArrayBuffer>> {
  const [iv, ciphertext] = value.split(":");
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unhex(iv), additionalData: encoder.encode(userId) },
    await encryptionKey(key), unhex(ciphertext),
  );
  return new Uint8Array(plain);
}

export async function totpAt(secret: Uint8Array<ArrayBuffer>, step: number): Promise<string> {
  const counter = new ArrayBuffer(8);
  new DataView(counter).setBigUint64(0, BigInt(step));
  const key = await crypto.subtle.importKey("raw", secret, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, counter);
  const view = new DataView(signature);
  const offset = view.getUint8(view.byteLength - 1) & 15;
  return String((view.getUint32(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}

export async function matchingStep(secret: Uint8Array<ArrayBuffer>, code: string, now: number): Promise<number | null> {
  const step = Math.floor(now / 30_000);
  for (const candidate of [step, step - 1, step + 1]) {
    if (equal(await totpAt(secret, candidate), code)) return candidate;
  }
  return null;
}

function base32(bytes: Uint8Array): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let pending = 0;
  let bits = 0;
  let result = "";
  for (const byte of bytes) {
    pending = ((pending << 8) | byte) & 8191;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      result += alphabet[(pending >> bits) & 31];
    }
  }
  if (bits) result += alphabet[(pending << (5 - bits)) & 31];
  return result;
}

export function totpSetup(secret: Uint8Array, username: string): { setupKey: string; uri: string } {
  const setupKey = base32(secret);
  return {
    setupKey,
    uri: "otpauth://totp/" + encodeURIComponent("Sistema Control Finansas:" + username) +
      "?" + new URLSearchParams({ secret: setupKey, issuer: "Sistema Control Finansas" }),
  };
}

export async function createBackupCodes() {
  return Promise.all(Array.from({ length: 8 }, async () => {
    const value = randomToken();
    return { value, hash: await tokenHash(value) };
  }));
}
