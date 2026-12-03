import { describe, expect, it } from 'vitest';
import {
  CERTIFICATES_UNAVAILABLE,
  unavailableCertificateServices,
} from '../../../src/composition/certificate-app-services.ts';

// Placeholder until the vault is wired (Phase 11): the TUI contract is whole,
// and every certificate operation fails with a safe message instead of acting.
describe('src/composition/certificate-app-services.ts', () => {
  it('lists no certificates and counts no assignments', async () => {
    const { certificates } = unavailableCertificateServices();

    expect(await certificates.list()).toEqual([]);
    expect(await certificates.countAssigned('any')).toBe(0);
  });

  it('refuses every write with the same safe message', async () => {
    const { certificates, assignCertificate } =
      unavailableCertificateServices();

    await expect(
      certificates.inspectImport({ path: '/x.p12', password: 'pw' }),
    ).rejects.toThrow(CERTIFICATES_UNAVAILABLE);
    await expect(certificates.commitImport('t', 'label')).rejects.toThrow(
      CERTIFICATES_UNAVAILABLE,
    );
    await expect(certificates.rename('id', 'label')).rejects.toThrow(
      CERTIFICATES_UNAVAILABLE,
    );
    await expect(certificates.remove('id')).rejects.toThrow(
      CERTIFICATES_UNAVAILABLE,
    );
    await expect(assignCertificate('slug', null)).rejects.toThrow(
      CERTIFICATES_UNAVAILABLE,
    );
  });

  it('has no origins to suggest and accepts any label shape', async () => {
    const services = unavailableCertificateServices();

    expect(await services.suggestedOrigins('slug')).toEqual([]);
    expect(services.certificates.validateLabel('x')).toBeNull();
  });
});
