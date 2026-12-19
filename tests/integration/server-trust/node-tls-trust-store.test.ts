import { X509Certificate } from 'node:crypto';
import tls from 'node:tls';
import { afterEach, describe, expect, it } from 'vitest';
import { createNodeTrustStore } from '../../../src/server-trust/adapters/node-tls-trust-store.ts';
import { certificateFixture } from '../../support/mtls-server.ts';

const FIXTURE_PEM = certificateFixture('aia-root.pem').toString('utf8');

function fingerprints(pems: readonly string[]): Set<string> {
  return new Set(pems.map((pem) => new X509Certificate(pem).fingerprint256));
}

describe('src/server-trust/adapters/node-tls-trust-store.ts', () => {
  const original = tls.getCACertificates('default');
  const store = createNodeTrustStore();

  afterEach(() => {
    tls.setDefaultCACertificates(original);
  });

  it('reads the default list Node uses', () => {
    expect(fingerprints(store.defaults())).toEqual(
      fingerprints(tls.getCACertificates('default')),
    );
    expect(store.defaults().length).toBeGreaterThan(0);
  });

  it('reads the system list without throwing', () => {
    expect(Array.isArray(store.system())).toBe(true);
  });

  it('replaces the default list, compared as fingerprint sets', () => {
    expect(
      fingerprints(store.defaults()).has(
        new X509Certificate(FIXTURE_PEM).fingerprint256,
      ),
    ).toBe(false);
    store.replaceDefaults([...store.defaults(), FIXTURE_PEM]);
    expect(fingerprints(store.defaults())).toEqual(
      fingerprints([...original, FIXTURE_PEM]),
    );
  });

  it('puts the original list back', () => {
    store.replaceDefaults([...original, FIXTURE_PEM]);
    store.replaceDefaults(original);
    expect(fingerprints(store.defaults())).toEqual(fingerprints(original));
  });
});
