/** Eight full 24-hour periods, including weekends, independent of local DST. */
export function invitationExpiry(issuedAt: number): number {
  return issuedAt + 8 * 86_400_000;
}
