import { describe, expect, it } from 'vitest';
import {
  IMPORT_FAILURE_KINDS,
  KEYSTORE_REASONS,
  USE_FAILURE_KINDS,
  VaultFailure,
  isVaultFailure,
  RECORDING_ONLY_FAILURE_KIND,
} from '../../../src/certificate-vault/domain/vault-errors.ts';

describe('src/certificate-vault/domain/vault-errors.ts', () => {
  it('pins the eleven import failure kinds', () => {
    expect([...IMPORT_FAILURE_KINDS]).toEqual([
      'wrong-password',
      'not-a-certificate',
      'unsupported',
      'file-missing',
      'file-denied',
      'file-too-large',
      'duplicate',
      'invalid-label',
      'keystore-unavailable',
      'key-missing',
      'vault-unreadable',
    ]);
  });

  it('pins the use-time failure kinds and the recording-only kind', () => {
    expect([...USE_FAILURE_KINDS]).toEqual([
      'certificate-missing',
      'certificate-expired',
      'vault-unreadable',
      'key-missing',
      'keystore-unavailable',
      'legacy-provider-unavailable',
    ]);
    expect(RECORDING_ONLY_FAILURE_KIND).toBe('debug-logging-enabled');
  });

  it('pins the keystore reasons', () => {
    expect([...KEYSTORE_REASONS]).toEqual([
      'tool-missing',
      'locked',
      'denied',
      'timed-out',
      'failed',
      'verify-mismatch',
    ]);
  });

  it('carries the typed failure and only its kind in the error message', () => {
    const failure = new VaultFailure({ kind: 'duplicate', label: 'FNMT' });

    expect(failure.failure).toEqual({ kind: 'duplicate', label: 'FNMT' });
    expect(failure.message).toBe('duplicate');
    expect(failure).toBeInstanceOf(Error);
  });

  it('recognizes vault failures and nothing else', () => {
    expect(isVaultFailure(new VaultFailure({ kind: 'key-missing' }))).toBe(
      true,
    );
    expect(isVaultFailure(new Error('key-missing'))).toBe(false);
    expect(isVaultFailure('key-missing')).toBe(false);
  });
});
