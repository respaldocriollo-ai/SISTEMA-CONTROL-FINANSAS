import assert from "node:assert/strict";
import { test } from "node:test";
import { currencyCatalog, currencyDigits, currencyInfo } from "../src/currency.ts";

test("the ISO currency snapshot includes common currencies and their minor-unit exponents", () => {
  assert.ok(currencyCatalog.length >= 179);
  assert.equal(currencyDigits("USD"), 2);
  assert.equal(currencyDigits("RUB"), 2);
  assert.equal(currencyDigits("MXN"), 2);
  assert.equal(currencyDigits("PEN"), 2);
  assert.equal(currencyDigits("JPY"), 0);
  assert.equal(currencyDigits("BHD"), 3);
  assert.equal(currencyDigits("CLF"), 4);
  assert.equal(currencyInfo("XCG")?.number, "532");
  assert.equal(currencyInfo("XXX"), undefined);
  assert.equal(currencyDigits("ZZZ"), undefined);
});
