import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

mkdirSync("public/vendor", { recursive: true });
copyFileSync("node_modules/qrcode-generator/dist/qrcode.mjs", "public/vendor/qrcode.mjs");
const currencyCatalog = JSON.parse(readFileSync("shared/currency-catalog.json", "utf8"));
writeFileSync("public/currency-catalog.js", `// Generated from shared/currency-catalog.json; do not edit by hand.\n` +
  `export const currencyCatalog = Object.freeze(${JSON.stringify(currencyCatalog.currencies)});\n` +
  `const byCode = new Map(currencyCatalog.map(currency => [currency.code, currency]));\n` +
  `export function currencyDigits(code) { const item = byCode.get(code); if (!item) throw new RangeError("UNSUPPORTED_CURRENCY"); return item.digits; }\n` +
  `export function localizedCurrencyName(code, locale) { const item = byCode.get(code); if (!item) return code; try { return new Intl.DisplayNames([locale], { type: "currency" }).of(code) || item.name; } catch { return item.name; } }\n`);
