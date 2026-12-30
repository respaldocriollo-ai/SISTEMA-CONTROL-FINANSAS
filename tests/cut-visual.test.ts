import {test} from "node:test";
import assert from "node:assert/strict";

test("visit chart keeps split receipts, signed refunds and previously received credit distinct", async () => {
  const {cutReceiptTotals} = await import("../public/cash-cut.js" as string);
  const receipt = (cash: string, transfer: string) => ({payments: [
    {method:"cash", signedMinor:cash}, {method:"transfer", signedMinor:transfer}
  ]});
  const result = cutReceiptTotals([
    {...receipt("2000", "1000"), isReversed:true},
    {...receipt("-2000", "-1000"), isReversal:true},
    {...receipt("500", "150"), isDeferred:true},
    {payments:[{method:"credit_applied", signedMinor:"500"}]},
    {payments:[{method:"credit_card", signedMinor:"-75"}]}
  ]);
  assert.equal(result.net, 575n);
  assert.equal(result.credit, 500n);
  assert.deepEqual([...result.methods], [["cash",500n],["transfer",150n],["credit_card",-75n]]);
  assert.equal(cutReceiptTotals([]).net, 0n);
});
