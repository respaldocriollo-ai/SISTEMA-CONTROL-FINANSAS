const id = /^[a-zA-Z0-9_-]{1,128}$/;
const amount = /^[1-9]\d{0,12}$/;
export const paymentMethods = ["cash", "transfer", "deposit", "credit_card", "debit_card", "card", "other"] as const;
const methods = new Set<string>(paymentMethods);
const limit = 1_000_000_000_000n;

export interface PaymentLine {
  accountId: string;
  method: string;
  amountMinor: number;
}

export function paymentLines(input: unknown, firstAccount: string, total: string): PaymentLine[] | null {
  if (!amount.test(total) || BigInt(total) > limit) return null;
  if (input === undefined) {
    return [{ accountId: firstAccount, method: "unspecified", amountMinor: Number(total) }];
  }
  if (!Array.isArray(input) || input.length < 1 || input.length > 10) return null;
  const normalized: PaymentLine[] = [];
  const used = new Set<string>();
  let sum = 0n;
  for (const item of input) {
    if (!item || typeof item !== "object" || Array.isArray(item)) return null;
    const { accountId, method, amountMinor } = item;
    if (typeof accountId !== "string" || !id.test(accountId) ||
        typeof method !== "string" || !methods.has(method) ||
        typeof amountMinor !== "string" || !amount.test(amountMinor) || BigInt(amountMinor) > limit) return null;
    const key = accountId + ":" + method;
    if (used.has(key)) return null;
    used.add(key);
    sum += BigInt(amountMinor);
    normalized.push({ accountId, method, amountMinor: Number(amountMinor) });
  }
  return sum === BigInt(total) && normalized[0].accountId === firstAccount ? normalized : null;
}
