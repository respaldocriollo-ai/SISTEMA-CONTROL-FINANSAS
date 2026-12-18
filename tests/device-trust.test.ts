import assert from "node:assert/strict";
import { test } from "node:test";
import { isTrustedDevice, trustExpiresAt } from "../src/identity/device-trust.ts";

test("trust lasts six calendar months and ends exactly at expiration or revocation", () => {
  const expires = trustExpiresAt(new Date("2025-08-31T17:15:00Z"));
  assert.equal(expires.toISOString(), "2026-02-28T17:15:00.000Z");
  const device = { expiresAt: expires.getTime(), revokedAt: null };
  const before = new Date(expires.getTime() - 1);
  assert.equal(isTrustedDevice(device, before), true);
  assert.equal(isTrustedDevice(device, expires), false);
  assert.equal(isTrustedDevice({ ...device, revokedAt: before.getTime() }, before), false);
});
