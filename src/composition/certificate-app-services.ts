import type { AppServices } from '../tui/application/ports/app-services.ts';

export const CERTIFICATES_UNAVAILABLE =
  'Client certificates are not available yet.';

type LibraryCertificateServices = Pick<
  AppServices['library'],
  'assignCertificate' | 'suggestedOrigins'
>;

export interface CertificateServices extends LibraryCertificateServices {
  readonly certificates: AppServices['certificates'];
}

const refuse = (): Promise<never> =>
  Promise.reject(new Error(CERTIFICATES_UNAVAILABLE));

/** Keeps the TUI contract whole until the vault is wired into composition. */
export function unavailableCertificateServices(): CertificateServices {
  return {
    assignCertificate: refuse,
    suggestedOrigins: () => Promise.resolve([]),
    certificates: {
      list: () => Promise.resolve([]),
      inspectImport: refuse,
      commitImport: refuse,
      discardImport: () => undefined,
      rename: refuse,
      remove: refuse,
      countAssigned: () => Promise.resolve(0),
      validateLabel: () => null,
    },
  };
}
