import { describe, expectTypeOf, it } from 'vitest';
import type { LaunchOptions } from '../../../src/recording-capture/application/ports/browser-launcher.ts';
import type {
  ClientCertificateSource,
  PreparedCertificate,
} from '../../../src/replay/application/ports/client-certificate-source.ts';
import type { CertificateAssignment } from '../../../src/shared/domain/certificate-assignment.ts';
import type { ClientCertificateHandoff } from '../../../src/shared/domain/client-certificate.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import type { AppServices } from '../../../src/tui/application/ports/app-services.ts';
import type {
  CertificateView,
  LibraryEntryView,
  LibraryCertificateView,
  PendingImportView,
} from '../../../src/tui/domain/app-views.ts';

describe('certificate contracts', () => {
  it('lets a recording carry an optional assignment of id and origins', () => {
    expectTypeOf<Recording['certificate']>().toEqualTypeOf<
      CertificateAssignment | undefined
    >();
    expectTypeOf<CertificateAssignment>().toEqualTypeOf<{
      readonly id: string;
      readonly origins: readonly string[];
    }>();
  });

  it('hands the launcher a decrypted certificate only when one is assigned', () => {
    expectTypeOf<LaunchOptions['clientCertificate']>().toEqualTypeOf<
      ClientCertificateHandoff | undefined
    >();
    expectTypeOf<
      ClientCertificateSource['handoffFor']
    >().returns.resolves.toEqualTypeOf<PreparedCertificate | null>();
    expectTypeOf<
      PreparedCertificate['handoff']
    >().toEqualTypeOf<ClientCertificateHandoff>();
  });

  it('exposes the vault to the TUI as views without secrets', () => {
    expectTypeOf<
      AppServices['certificates']['list']
    >().returns.resolves.toEqualTypeOf<readonly CertificateView[]>();
    expectTypeOf<
      AppServices['certificates']['inspectImport']
    >().returns.resolves.toEqualTypeOf<PendingImportView>();
    expectTypeOf<keyof PendingImportView>().toEqualTypeOf<
      'token' | 'suggestedLabel' | 'preview'
    >();
  });

  it('assigns or unassigns through one library operation', () => {
    expectTypeOf<AppServices['library']['assignCertificate']>()
      .parameter(1)
      .toEqualTypeOf<CertificateAssignment | null>();
    expectTypeOf<
      Extract<LibraryEntryView, { kind: 'valid' }>['certificate']
    >().toEqualTypeOf<LibraryCertificateView | undefined>();
  });
});
