import assert from "node:assert/strict";
import { test } from "node:test";
import { invitationExpiry } from "../src/identity/business-days.ts";

test("invitation counts five weekdays after issuance and skips weekends", () => {
  assert.equal(invitationExpiry(Date.parse("2026-07-03T18:00:00Z")), Date.parse("2026-07-10T18:00:00Z"));
  assert.equal(invitationExpiry(Date.parse("2026-07-04T18:00:00Z")), Date.parse("2026-07-10T18:00:00Z"));
});
