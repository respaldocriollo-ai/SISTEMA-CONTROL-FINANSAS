import {totpAt} from "../src/identity/crypto.ts";

export async function enrollmentCode(base32: string) {
  let pending = 0;
  let bits = 0;
  const bytes: number[] = [];
  for (const character of base32) {
    pending = ((pending << 5) | "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(character)) & 4095;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      bytes.push((pending >> bits) & 255);
    }
  }
  return totpAt(Uint8Array.from(bytes), Math.floor(Date.now() / 30_000));
}
