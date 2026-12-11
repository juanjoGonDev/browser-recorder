import { X509Certificate } from 'node:crypto';
import tls from 'node:tls';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createServerTrust } from '../../../src/composition/server-trust-wiring.ts';

const fingerprintsOf = (pems: readonly string[]): Set<string> =>
  new Set(pems.map((pem) => new X509Certificate(pem).fingerprint256));

describe('src/composition/server-trust-wiring.ts', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('reads no CA store when it is built', () => {
    const spy = vi.spyOn(tls, 'getCACertificates');
    createServerTrust();
    expect(spy).not.toHaveBeenCalled();
  });

  it('completes nothing, and reads no store, for no origins', async () => {
    const spy = vi.spyOn(tls, 'getCACertificates');
    await expect(createServerTrust().complete([])).resolves.toEqual([]);
    expect(spy).not.toHaveBeenCalled();
  });

  it('never rejects when the trust store throws', async () => {
    vi.spyOn(tls, 'getCACertificates').mockImplementation(() => {
      throw new Error('no store');
    });
    await expect(
      createServerTrust().complete(['https://127.0.0.1:1']),
    ).resolves.toEqual([]);
  });

  it('returns a no-op restore for an empty list when the store throws', () => {
    vi.spyOn(tls, 'getCACertificates').mockImplementation(() => {
      throw new Error('no store');
    });
    const setDefault = vi.spyOn(tls, 'setDefaultCACertificates');
    const restore = createServerTrust().trust([]);
    restore();
    expect(setDefault).not.toHaveBeenCalled();
  });

  it('sets the list and restores it once', () => {
    const original = tls.getCACertificates('default');
    const setDefault = vi.spyOn(tls, 'setDefaultCACertificates');
    const restore = createServerTrust().trust([]);
    restore();
    restore();
    expect(setDefault).toHaveBeenCalledTimes(2);
    expect(fingerprintsOf(tls.getCACertificates('default'))).toEqual(
      fingerprintsOf(original),
    );
  });
});
