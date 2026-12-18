export interface DeviceTrust {
  readonly expiresAt: number;
  readonly revokedAt: number | null;
}

export function trustExpiresAt(verifiedAt: Date): Date {
  const expires = new Date(verifiedAt);
  if (!Number.isFinite(expires.getTime())) throw new RangeError("INVALID_VERIFICATION_DATE");

  const day = expires.getUTCDate();
  expires.setUTCDate(1);
  expires.setUTCMonth(expires.getUTCMonth() + 6);
  const lastDay = new Date(expires);
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0);
  expires.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  return expires;
}

export function isTrustedDevice(device: DeviceTrust, now: Date): boolean {
  return device.revokedAt === null && now.getTime() < device.expiresAt;
}
