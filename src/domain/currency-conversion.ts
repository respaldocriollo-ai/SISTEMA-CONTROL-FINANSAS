import { currencyDigits } from "../currency.ts";

interface DecimalRate {
  numerator: bigint;
  denominator: bigint;
}

function parsePositiveRate(rate: string): DecimalRate {
  const match = /^(0|[1-9]\d{0,17})(?:\.(\d{1,18}))?$/.exec(rate);
  if (!match) throw new Error("INVALID_EXCHANGE_RATE");
  const fraction = match[2] ?? "";
  const numerator = BigInt(match[1] + fraction);
  if (numerator <= 0n) throw new Error("INVALID_EXCHANGE_RATE");
  return { numerator, denominator: 10n ** BigInt(fraction.length) };
}

/**
 * Convert minor units using a quote expressed as target major units per one source major unit.
 * Round to the target currency exponent, with exact ties rounded away from zero.
 */
export function convertMinorUnits(amountMinor: bigint, sourceCurrency: string, targetCurrency: string, rate: string): bigint {
  const sourceDigits = currencyDigits(sourceCurrency);
  const targetDigits = currencyDigits(targetCurrency);
  if (sourceDigits === undefined || targetDigits === undefined) throw new Error("UNSUPPORTED_CURRENCY");
  if (sourceCurrency === targetCurrency) return amountMinor;

  const decimal = parsePositiveRate(rate);
  const negative = amountMinor < 0n;
  const absolute = negative ? -amountMinor : amountMinor;
  const numerator = absolute * decimal.numerator * 10n ** BigInt(targetDigits);
  const denominator = decimal.denominator * 10n ** BigInt(sourceDigits);
  let rounded = numerator / denominator;
  if ((numerator % denominator) * 2n >= denominator) rounded += 1n;
  return negative ? -rounded : rounded;
}
