/** Count Monday through Friday after issuance, at the same UTC time. */
export function invitationExpiry(issuedAt: number): number {
  const expiry = new Date(issuedAt);
  let remaining = 5;
  while (remaining > 0) {
    expiry.setUTCDate(expiry.getUTCDate() + 1);
    const day = expiry.getUTCDay();
    if (day !== 0 && day !== 6) remaining--;
  }
  return expiry.getTime();
}
