export function parseMilli(text,kind) {
  const match = /^([+-]?)(\d+)(?:[.,](\d{1,3}))?$/.exec(text.trim().replace(/^−/,"-"));
  if (!match || (match[1] && kind!=="adjustment")) return null;
  const value = BigInt(match[2]+(match[3]??"").padEnd(3,"0"));
  if (value>1000000000000n || (!value && kind!=="minimum")) return null;
  return String(match[1]==="-" ? -value : value);
}
