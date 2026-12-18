import assert from "node:assert/strict";
import { test } from "node:test";
import { assertBalanced, recordLoan, recordTransfer, reverseEntry, transferPostings, type Account } from "../src/domain/journal.ts";

const cash: Account = { id: "cash", bookId: "home", currency: "USD", kind: "asset" };
const loan: Account = { id: "loan", bookId: "home", currency: "USD", kind: "liability" };

test("loan proceeds create cash and a liability, and reversal offsets both postings", () => {
  const entry = recordLoan(cash, loan, 100_000n);
  assert.deepEqual(entry.postings, [
    { account: cash, side: "debit", minor: 100_000n },
    { account: loan, side: "credit", minor: 100_000n },
  ]);

  const reversal = reverseEntry(entry);
  assertBalanced(reversal);
  for (const [index, posting] of reversal.postings.entries()) {
    assert.equal(posting.account, entry.postings[index].account);
    assert.equal(posting.minor, entry.postings[index].minor);
    assert.notEqual(posting.side, entry.postings[index].side);
  }
});

test("cross-book postings and unequal amounts cannot be recorded", () => {
  assert.throws(() => recordLoan(cash, { ...loan, bookId: "business" }, 100n), /POSTING_SCOPE_MISMATCH/);
  const entry = recordLoan(cash, loan, 100n);
  assert.throws(() => assertBalanced({
    ...entry,
    postings: [entry.postings[0], { ...entry.postings[1], minor: 99n }],
  }), /UNBALANCED_ENTRY/);
});

test("transfers move value between asset accounts without changing total assets", () => {
  const bank: Account = { id: "bank", bookId: "home", currency: "USD", kind: "asset" };
  const transfer = recordTransfer(cash, bank, 12_345n);
  assert.deepEqual(transferPostings(transfer).postings, [
    { account: bank, side: "debit", minor: 12_345n },
    { account: cash, side: "credit", minor: 12_345n },
  ]);
  assert.throws(() => recordTransfer(cash, { ...bank, bookId: "business" }, 1n), /TRANSFER_SCOPE_MISMATCH/);
  assert.throws(() => recordTransfer(cash, cash, 1n), /INVALID_TRANSFER_ACCOUNTS/);
  assert.throws(() => recordTransfer(cash, bank, 0n), /INVALID_TRANSFER_AMOUNT/);
});
