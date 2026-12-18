type AccountKind = "asset" | "liability" | "equity" | "income" | "expense";
type Side = "debit" | "credit";

export interface Account {
  readonly id: string;
  readonly bookId: string;
  readonly currency: string;
  readonly kind: AccountKind;
}

export interface Posting {
  readonly account: Account;
  readonly side: Side;
  readonly minor: bigint;
}

export interface JournalEntry {
  readonly bookId: string;
  readonly currency: string;
  readonly postings: readonly Posting[];
}

export function assertBalanced(entry: JournalEntry): void {
  let balance = 0n;
  let debit = 0n;
  if (entry.postings.length < 2) throw new Error("ENTRY_REQUIRES_POSTINGS");

  for (const posting of entry.postings) {
    if (posting.account.bookId !== entry.bookId || posting.account.currency !== entry.currency) {
      throw new Error("POSTING_SCOPE_MISMATCH");
    }
    if (posting.minor <= 0n) throw new Error("INVALID_POSTING_AMOUNT");

    if (posting.side === "debit") {
      debit += posting.minor;
      balance += posting.minor;
    } else {
      balance -= posting.minor;
    }
  }

  if (debit === 0n || balance !== 0n) throw new Error("UNBALANCED_ENTRY");
}

export function recordLoan(cash: Account, payable: Account, principal: bigint): JournalEntry {
  if (cash.kind !== "asset" || payable.kind !== "liability") {
    throw new Error("INVALID_LOAN_ACCOUNTS");
  }

  const entry: JournalEntry = {
    bookId: cash.bookId,
    currency: cash.currency,
    postings: [
      { account: cash, side: "debit", minor: principal },
      { account: payable, side: "credit", minor: principal },
    ],
  };
  assertBalanced(entry);
  return entry;
}

export function reverseEntry(entry: JournalEntry): JournalEntry {
  assertBalanced(entry);
  return {
    ...entry,
    postings: entry.postings.map(posting => ({
      ...posting,
      side: posting.side === "debit" ? "credit" : "debit",
    })),
  };
}
