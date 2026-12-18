import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { totpAt } from "../src/identity/crypto.ts";

const origin = "http://127.0.0.1:8787";
const { password, totpHex } = JSON.parse(readFileSync(".wrangler/local-fixture/account.json", "utf8"));
const code = await totpAt(Uint8Array.from(Buffer.from(totpHex, "hex")), Math.floor(Date.now() / 30_000));
const post = (path: string, data: unknown, cookie?: string) => fetch(origin + "/api/v1/auth/" + path, {
  method: "POST",
  headers: { origin, "content-type": "application/json", ...(cookie ? { cookie } : {}) },
  body: JSON.stringify(data),
});
const denied = await fetch(origin + "/api/v1/auth/me");
assert.equal(denied.status, 401);
const login = await post("login", { username: "piloto", password, code, trust: true });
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
assert.ok(books.every((book: { familyId: string }) => book.familyId === "synthetic-family"));
const draft = { name: "Proyecto de prueba", currency: "USD", timeZone: "America/Guayaquil" };
const createBook = (familyId: string) => fetch(booksUrl, { method: "POST",
  headers: { cookie: session, origin, "content-type": "application/json" },
  body: JSON.stringify({ ...draft, familyId }),
});
assert.equal((await createBook("synthetic-other")).status, 404);
assert.equal((await createBook("synthetic-family")).status, 201);
assert.equal((await post("logout", {}, session)).status, 200);
assert.equal((await fetch(origin + "/api/v1/auth/me", { headers: { cookie: session } })).status, 401);
assert.equal((await post("login", { username: "piloto", password }, device)).status, 200);
console.log("Autenticación local verificada: sesión, TOTP de un uso, cierre, dispositivo de confianza y aislamiento de proyectos.");
