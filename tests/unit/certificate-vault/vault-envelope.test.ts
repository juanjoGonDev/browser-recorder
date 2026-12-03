import { describe, expect, it } from 'vitest';
import {
  VAULT_FORMAT,
  aadFor,
  assertKeyId,
  parseEnvelope,
  serializeEnvelope,
} from '../../../src/certificate-vault/domain/vault-envelope.ts';
import type { VaultFailure } from '../../../src/certificate-vault/domain/vault-errors.ts';

const sealed = { iv: 'aXY=', tag: 'dGFn', data: 'ZGF0YQ==' };

const failureOf = (action: () => unknown): unknown => {
  try {
    action();
  } catch (error) {
    return (error as VaultFailure).failure;
  }
  return undefined;
};

const unreadableKind = { kind: 'vault-unreadable' };

describe('src/certificate-vault/domain/vault-envelope.ts', () => {
  it('round-trips an envelope', () => {
    const text = serializeEnvelope('0123456789abcdef', sealed);

    expect(parseEnvelope(text)).toEqual({
      format: VAULT_FORMAT,
      version: 1,
      keyId: '0123456789abcdef',
      ...sealed,
    });
  });

  it('derives the AAD from the key id', () => {
    expect(aadFor('abc')).toBe('browser-recorder/certificate-vault/v1/abc');
    expect(aadFor('def')).not.toBe(aadFor('abc'));
  });

  it('rejects malformed JSON, non-objects and unknown formats or versions', () => {
    const good = JSON.parse(serializeEnvelope('k', sealed)) as object;

    expect(failureOf(() => parseEnvelope('{nope'))).toEqual(unreadableKind);
    expect(failureOf(() => parseEnvelope('[]'))).toEqual(unreadableKind);
    expect(
      failureOf(() => parseEnvelope(JSON.stringify({ ...good, format: 'x' }))),
    ).toEqual(unreadableKind);
    expect(
      failureOf(() => parseEnvelope(JSON.stringify({ ...good, version: 2 }))),
    ).toEqual(unreadableKind);
  });

  it('rejects missing or non-base64 fields', () => {
    const good = JSON.parse(serializeEnvelope('k', sealed)) as object;

    expect(
      failureOf(() => parseEnvelope(JSON.stringify({ ...good, iv: 1 }))),
    ).toEqual(unreadableKind);
    expect(
      failureOf(() => parseEnvelope(JSON.stringify({ ...good, tag: '***' }))),
    ).toEqual(unreadableKind);
    expect(
      failureOf(() => parseEnvelope(JSON.stringify({ ...good, keyId: '' }))),
    ).toEqual(unreadableKind);
  });

  it('accepts a matching key id and rejects a mismatch as unreadable', () => {
    const envelope = parseEnvelope(serializeEnvelope('aaaa', sealed));

    expect(() => {
      assertKeyId(envelope, 'aaaa');
    }).not.toThrow();
    expect(
      failureOf(() => {
        assertKeyId(envelope, 'bbbb');
      }),
    ).toEqual(unreadableKind);
  });
});
