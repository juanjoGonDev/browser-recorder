import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createNodeVaultCrypto } from '../../../src/certificate-vault/adapters/node-vault-crypto.ts';

const crypto = createNodeVaultCrypto();
const aad = 'browser-recorder/certificate-vault/v1/abc';

describe('src/certificate-vault/adapters/node-vault-crypto.ts', () => {
  it('creates 32-byte keys that differ every time', () => {
    const first = crypto.newKey();

    expect(first).toHaveLength(32);
    expect(Buffer.from(first).equals(Buffer.from(crypto.newKey()))).toBe(false);
  });

  it('creates v4 UUIDs', () => {
    expect(crypto.newId()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
    expect(crypto.newId()).not.toBe(crypto.newId());
  });

  it('derives the key id as the first 16 hex chars of the labelled HMAC', () => {
    const key = crypto.newKey();
    const expected = createHmac('sha256', key)
      .update('browser-recorder/certificate-vault/key-id')
      .digest('hex')
      .slice(0, 16);

    expect(crypto.keyIdOf(key)).toBe(expected);
    expect(crypto.keyIdOf(crypto.newKey())).not.toBe(expected);
  });

  it('seals and opens with the same key and AAD', () => {
    const key = crypto.newKey();
    const sealed = crypto.seal(key, 'top secret', aad);

    expect(crypto.open(key, sealed, aad)).toBe('top secret');
    expect(sealed.data).not.toContain('top secret');
  });

  it('uses a fresh IV, so equal plaintexts give different ciphertexts', () => {
    const key = crypto.newKey();
    const first = crypto.seal(key, 'same', aad);
    const second = crypto.seal(key, 'same', aad);

    expect(first.iv).not.toBe(second.iv);
    expect(first.data).not.toBe(second.data);
  });

  it('returns null for a wrong key, AAD or any tampered part', () => {
    const key = crypto.newKey();
    const sealed = crypto.seal(key, 'top secret', aad);
    const flip = (value: string): string =>
      Buffer.from(
        Buffer.from(value, 'base64').map((byte) => byte ^ 1),
      ).toString('base64');

    expect(crypto.open(crypto.newKey(), sealed, aad)).toBeNull();
    expect(crypto.open(key, sealed, `${aad}x`)).toBeNull();
    expect(
      crypto.open(key, { ...sealed, data: flip(sealed.data) }, aad),
    ).toBeNull();
    expect(
      crypto.open(key, { ...sealed, tag: flip(sealed.tag) }, aad),
    ).toBeNull();
    expect(
      crypto.open(key, { ...sealed, iv: flip(sealed.iv) }, aad),
    ).toBeNull();
    expect(crypto.open(new Uint8Array(3), sealed, aad)).toBeNull();
  });

  it('rejects a truncated tag and a wrong-length IV instead of accepting them', () => {
    const key = crypto.newKey();
    const sealed = crypto.seal(key, 'top secret', aad);
    const cut = (value: string, bytes: number): string =>
      Buffer.from(value, 'base64').subarray(0, bytes).toString('base64');

    expect(crypto.open(key, sealed, aad)).toBe('top secret');
    expect(
      crypto.open(key, { ...sealed, tag: cut(sealed.tag, 4) }, aad),
    ).toBeNull();
    expect(
      crypto.open(key, { ...sealed, tag: cut(sealed.tag, 15) }, aad),
    ).toBeNull();
    expect(
      crypto.open(key, { ...sealed, iv: cut(sealed.iv, 8) }, aad),
    ).toBeNull();
    expect(
      crypto.open(key, { ...sealed, iv: `${sealed.iv}AAAA` }, aad),
    ).toBeNull();
  });
});
