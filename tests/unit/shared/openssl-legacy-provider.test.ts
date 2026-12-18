import { describe, expect, it } from 'vitest';

import {
  hasOpenSslProviders,
  legacyProviderArgs,
} from '../../../src/shared/domain/openssl-legacy-provider.ts';

const FLAG = '--openssl-legacy-provider';

describe('src/shared/domain/openssl-legacy-provider.ts', () => {
  it('knows which builds have providers', () => {
    expect(hasOpenSslProviders('3.0.13')).toBe(true);
    expect(hasOpenSslProviders('3.0.15+quic')).toBe(true);
    expect(hasOpenSslProviders('4.0.0')).toBe(true);
    expect(hasOpenSslProviders('1.1.1w')).toBe(false);
    expect(hasOpenSslProviders(undefined)).toBe(false);
    expect(hasOpenSslProviders('garbage')).toBe(false);
  });

  it('passes the flag only on a build that registers it', () => {
    expect(legacyProviderArgs('3.0.13')).toStrictEqual([FLAG]);
    expect(legacyProviderArgs('1.1.1w')).toStrictEqual([]);
    expect(legacyProviderArgs(undefined)).toStrictEqual([]);
  });
});
