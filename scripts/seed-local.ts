import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { encryptTotp, passwordVerifier, randomToken, tokenHash } from "../src/identity/crypto.ts";

const dir = ".wrangler/local-fixture";
const fixturePath = dir + "/account.json";
const userId = "synthetic-owner";
const username = "piloto";
mkdirSync(dir, { recursive: true, mode: 0o700 });

interface Fixture {
  password: string;
  totpHex: string;
  backupCode: string;
  key: string;
}

const fixture: Fixture = existsSync(fixturePath)
  ? JSON.parse(readFileSync(fixturePath, "utf8"))
  : { password: randomToken(), totpHex: randomToken().slice(0, 40), backupCode: randomToken(), key: randomToken() };
if (existsSync(".dev.vars")) {
  const key = /^TOTP_KEY=([a-f0-9]{64})$/m.exec(readFileSync(".dev.vars", "utf8"))?.[1];
  if (key !== fixture.key) throw new Error("Existing .dev.vars does not match local fixture; it was preserved.");
} else {
  writeFileSync(".dev.vars", "TOTP_KEY=" + fixture.key + "\n", { mode: 0o600 });
}
if (!existsSync(fixturePath)) writeFileSync(fixturePath, JSON.stringify(fixture), { mode: 0o600 });

const verifier = await passwordVerifier(fixture.password);
const encrypted = await encryptTotp(Uint8Array.from(Buffer.from(fixture.totpHex, "hex")), fixture.key, userId);
const recoveryHash = await tokenHash(fixture.backupCode);
const q = (value: string) => "'" + value.replaceAll("'", "''") + "'";
const sql = `
INSERT OR IGNORE INTO users VALUES (${q(userId)}, ${q(username)}, ${q(verifier)}, NULL);
INSERT OR IGNORE INTO users VALUES ('synthetic-peer', 'titular-piloto', ${q(verifier)}, NULL);
INSERT OR IGNORE INTO users VALUES ('synthetic-cashier', 'caja-piloto', ${q(verifier)}, NULL);
INSERT OR IGNORE INTO totp_credentials VALUES (${q(userId)}, ${q(encrypted)}, '1', 1, NULL);
INSERT OR IGNORE INTO totp_credentials VALUES ('synthetic-peer', ${q(await encryptTotp(Uint8Array.from(Buffer.from(fixture.totpHex, 'hex')), fixture.key, 'synthetic-peer'))}, '1', 1, NULL);
INSERT OR IGNORE INTO totp_credentials VALUES ('synthetic-cashier', ${q(await encryptTotp(Uint8Array.from(Buffer.from(fixture.totpHex, 'hex')), fixture.key, 'synthetic-cashier'))}, '1', 1, NULL);
INSERT OR IGNORE INTO recovery_codes (code_hash, user_id, consumed_at) VALUES (${q(recoveryHash)}, ${q(userId)}, NULL);
INSERT OR IGNORE INTO families VALUES ('synthetic-family', 'Familia de pruebas'), ('synthetic-other', 'Otra familia');
INSERT OR IGNORE INTO family_memberships VALUES ('synthetic-family', ${q(userId)}, 'owner', NULL), ('synthetic-family','synthetic-peer','owner',NULL);
INSERT OR IGNORE INTO books (family_id, id, legal_entity_id, kind, name, currency, time_zone, archived_at)
VALUES ('synthetic-family','synthetic-home',NULL,'household','Hogar de pruebas','USD','America/Guayaquil',NULL),
  ('synthetic-other','synthetic-other-home',NULL,'household','Otro hogar','USD','America/Guayaquil',NULL),
  ('synthetic-family','synthetic-shop',NULL,'project','Negocio de pruebas','USD','America/Guayaquil',NULL);
INSERT OR IGNORE INTO ledger_accounts (family_id, book_id, id, name, kind, archived_at) VALUES
  ('synthetic-family','synthetic-home','test-cash','Efectivo','cash',NULL),
  ('synthetic-family','synthetic-home','test-income','Ingresos','income',NULL),
  ('synthetic-family','synthetic-home','test-expense','Gastos','expense',NULL),
  ('synthetic-family','synthetic-shop','shop-cash','Efectivo de caja','cash',NULL),
  ('synthetic-family','synthetic-shop','shop-income','Ingresos de caja','income',NULL),
  ('synthetic-family','synthetic-shop','shop-expense','Gastos de caja','expense',NULL);
`;
const sqlPath = dir + "/seed.sql";
writeFileSync(sqlPath, sql, { mode: 0o600 });
const persistArgs = process.env.FINANSAS_LOCAL_STATE ? ["--persist-to", process.env.FINANSAS_LOCAL_STATE] : [];
const command = spawnSync("node", [
  "node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--local", ...persistArgs, "--file", sqlPath,
], { stdio: "inherit" });
if (command.status !== 0) process.exit(command.status ?? 1);
console.log("Cuenta sintética lista. Credenciales locales en " + fixturePath);
