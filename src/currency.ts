import catalog from "../shared/currency-catalog.json" with { type: "json" };

export interface CurrencyInfo {
  code: string;
  number: string;
  digits: number;
  name: string;
  countries: string[];
}

export const currencyCatalog: readonly CurrencyInfo[] = catalog.currencies;
const currenciesByCode = new Map(currencyCatalog.map(currency => [currency.code, currency]));

export function currencyInfo(code: string): CurrencyInfo | undefined {
  return currenciesByCode.get(code);
}

export function currencyDigits(code: string): number | undefined {
  return currencyInfo(code)?.digits;
}
