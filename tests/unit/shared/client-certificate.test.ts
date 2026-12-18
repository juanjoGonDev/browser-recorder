import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  OPENSSL_LEGACY_PROVIDER_FLAG,
  type ClientCertificateHandoff,
} from '../../../src/shared/domain/client-certificate.ts';

describe('src/shared/domain/client-certificate.ts', () => {
  it('pins the Node flag that loads the OpenSSL legacy provider', () => {
    expect(OPENSSL_LEGACY_PROVIDER_FLAG).toBe('--openssl-legacy-provider');
  });

  it('describes the hand-off as label, pfx, passphrase, origins and extra CA certificates', () => {
    expectTypeOf<keyof ClientCertificateHandoff>().toEqualTypeOf<
      'label' | 'pfxBase64' | 'passphrase' | 'origins' | 'extraCaCertificates'
    >();
  });
});
