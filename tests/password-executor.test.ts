import assert from "node:assert/strict";
import { test } from "node:test";
import { passwordVerifier, verifyPassword } from "../src/identity/crypto.ts";
import { PasswordExecutor, type PasswordExecutorBinding } from "../src/identity/password-executor.ts";

test("the private executor preserves existing password verifier compatibility", async () => {
  const executor = new PasswordExecutor();
  const binding: PasswordExecutorBinding = { idFromName: name => name, get: () => executor };
  const salt = "2".repeat(64);
  const previous = await passwordVerifier("synthetic-password", salt);
  assert.equal(await passwordVerifier("synthetic-password", salt, binding), previous);
  assert.equal(await verifyPassword("incorrect-password", previous, binding), false);
});
