import { describe, expect, it } from 'vitest';
import { createPendingImportSlot } from '../../../src/certificate-vault/application/pending-import.ts';
import { isVaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';
import { okInspection } from '../../support/certificate-vault-builders.ts';

const data = (pfxBase64: string) => ({
  pfxBase64,
  passphrase: 'pw',
  inspection: okInspection(),
});

const tokens = () => {
  let count = 0;
  return () => {
    count += 1;
    return `token-${String(count)}`;
  };
};

describe('src/certificate-vault/application/pending-import.ts', () => {
  it('holds one import under its token', () => {
    const slot = createPendingImportSlot(tokens());

    const token = slot.put(data('a'));

    expect(slot.get(token)).toEqual({ token, ...data('a') });
  });

  it('is replaced by a new prepare, which makes the old token unknown', () => {
    const slot = createPendingImportSlot(tokens());
    const first = slot.put(data('a'));

    const second = slot.put(data('b'));

    expect(second).not.toBe(first);
    expect(() => slot.get(first)).toThrow('Unknown pending import token');
    expect(slot.get(second).pfxBase64).toBe('b');
  });

  it('is emptied by discard and by clear', () => {
    const slot = createPendingImportSlot(tokens());
    const token = slot.put(data('a'));

    slot.discard(token);
    expect(() => slot.get(token)).toThrow(Error);

    const next = slot.put(data('b'));
    slot.clear();
    expect(() => slot.get(next)).toThrow(Error);
  });

  it('ignores a discard with an unknown token instead of emptying the slot', () => {
    const slot = createPendingImportSlot(tokens());
    const token = slot.put(data('a'));

    slot.discard('stale');

    expect(slot.get(token).pfxBase64).toBe('a');
  });

  it('treats an unknown token as a programming error, not a vault failure', () => {
    const slot = createPendingImportSlot(tokens());
    let caught: unknown;

    try {
      slot.get('nope');
    } catch (error) {
      caught = error;
    }

    expect(caught).toBeInstanceOf(Error);
    expect(isVaultFailure(caught)).toBe(false);
  });
});
