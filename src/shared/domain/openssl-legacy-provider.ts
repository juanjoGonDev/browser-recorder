import { OPENSSL_LEGACY_PROVIDER_FLAG } from './client-certificate.ts';

const FIRST_OPENSSL_WITH_PROVIDERS = 3;

/**
 * Node registers `--openssl-legacy-provider` only on OpenSSL 3; older builds
 * exit with "bad option" and load RC2 and 3DES without a provider anyway.
 */
export function hasOpenSslProviders(openssl: string | undefined): boolean {
  const major = Number.parseInt(openssl ?? '', 10);
  return major >= FIRST_OPENSSL_WITH_PROVIDERS;
}

/** The Node options that enable the legacy provider where it exists. */
export function legacyProviderArgs(
  openssl: string | undefined,
): readonly string[] {
  return hasOpenSslProviders(openssl) ? [OPENSSL_LEGACY_PROVIDER_FLAG] : [];
}
