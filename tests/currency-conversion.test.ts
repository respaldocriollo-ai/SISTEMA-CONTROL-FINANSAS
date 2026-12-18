import assert from "node:assert/strict";
import { test } from "node:test";
import { convertMinorUnits } from "../src/domain/currency-conversion.ts";

test("conversion respects the source and target ISO minor-unit exponents", () => {
  assert.equal(convertMinorUnits(10_000n, "USD", "PEN", "3.75"), 37_500n);
  assert.equal(convertMinorUnits(10_000n, "USD", "JPY", "150"), 15_000n);
  assert.equal(convertMinorUnits(1_000n, "JPY", "USD", "0.0067"), 670n);
  assert.equal(convertMinorUnits(10_000n, "USD", "BHD", "0.3765"), 37_650n);
  assert.equal(convertMinorUnits(10_000n, "USD", "CLF", "0.000025"), 25n);
});

test("conversion rounds exact half units away from zero using integer arithmetic", () => {
  assert.equal(convertMinorUnits(1n, "USD", "JPY", "0.005"), 0n);
  assert.equal(convertMinorUnits(1n, "JPY", "USD", "0.005"), 1n);
  assert.equal(convertMinorUnits(-1n, "JPY", "USD", "0.005"), -1n);
  assert.equal(convertMinorUnits(0n, "USD", "PEN", "3.75"), 0n);
});

test("conversion rejects unsupported currencies and ambiguous or nonpositive rates", () => {
  assert.throws(() => convertMinorUnits(1n, "ZZZ", "USD", "1"), /UNSUPPORTED_CURRENCY/);
  for (const rate of ["0", "-1", ".5", "01.2", "1e-3", "1.1234567890123456789", "1."]) {
    assert.throws(() => convertMinorUnits(100n, "USD", "PEN", rate), /INVALID_EXCHANGE_RATE/);
  }
});
