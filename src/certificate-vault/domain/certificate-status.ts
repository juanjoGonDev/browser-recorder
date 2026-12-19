export type CertificateStatus = 'valid' | 'expiring-soon' | 'expired';

export const EXPIRING_SOON_DAYS = 30;

export interface StatusResult {
  readonly status: CertificateStatus;
  /** Whole UTC calendar days to the expiry date; zero or negative once past. */
  readonly daysLeft: number;
}

const MS_PER_DAY = 86_400_000;

const utcDayNumber = (date: Date): number =>
  Math.floor(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()) /
      MS_PER_DAY,
  );

/** The R12 table: the clock is injected so boundaries are testable. */
export function computeStatus(validToIso: string, now: Date): StatusResult {
  const validTo = new Date(validToIso);
  const daysLeft = utcDayNumber(validTo) - utcDayNumber(now);
  if (validTo.getTime() <= now.getTime()) {
    return { status: 'expired', daysLeft };
  }
  const isSoon = daysLeft <= EXPIRING_SOON_DAYS;
  return { status: isSoon ? 'expiring-soon' : 'valid', daysLeft };
}
