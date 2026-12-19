import { describe, expect, it } from 'vitest';
import { computeStatus } from '../../../src/certificate-vault/domain/certificate-status.ts';

const now = new Date('2026-12-03T10:00:00.000Z');

describe('src/certificate-vault/domain/certificate-status.ts', () => {
  it('is valid when more than 30 calendar days remain', () => {
    expect(computeStatus('2027-03-01T00:00:00.000Z', now)).toEqual({
      status: 'valid',
      daysLeft: 88,
    });
  });

  it('is expiring-soon at exactly 30 calendar days and valid at 31', () => {
    expect(computeStatus('2027-01-02T00:00:00.000Z', now)).toEqual({
      status: 'expiring-soon',
      daysLeft: 30,
    });
    expect(computeStatus('2027-01-03T00:00:00.000Z', now)).toEqual({
      status: 'valid',
      daysLeft: 31,
    });
  });

  it('is expired when the expiry instant equals now', () => {
    expect(computeStatus(now.toISOString(), now).status).toBe('expired');
  });

  it('is expired when the expiry is before now and one ms later is not', () => {
    expect(computeStatus('2026-12-02T00:00:00.000Z', now).status).toBe(
      'expired',
    );
    expect(computeStatus('2026-12-03T10:00:00.001Z', now)).toEqual({
      status: 'expiring-soon',
      daysLeft: 0,
    });
  });

  it('counts UTC calendar days across midnight, not elapsed hours', () => {
    const lateNight = new Date('2026-12-03T23:59:59.000Z');

    expect(computeStatus('2026-12-04T00:00:01.000Z', lateNight)).toEqual({
      status: 'expiring-soon',
      daysLeft: 1,
    });
    const earlyMorning = new Date('2026-12-03T00:00:01.000Z');
    expect(
      computeStatus('2027-01-02T23:59:59.000Z', earlyMorning).daysLeft,
    ).toBe(30);
  });
});
