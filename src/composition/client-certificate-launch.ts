import type { CertificateVault } from '../certificate-vault/application/certificate-vault.ts';
import type { TlsLoadCheck } from '../certificate-vault/application/ports/tls-load-check.ts';
import {
  isVaultFailure,
  type VaultFailureDetail,
} from '../certificate-vault/domain/vault-errors.ts';
import type {
  ClientCertificateSource,
  PreparedCertificate,
} from '../replay/application/ports/client-certificate-source.ts';
import type { CertificateAssignment } from '../shared/domain/certificate-assignment.ts';
import type { Recording } from '../shared/domain/recording.ts';
import {
  describeVaultFailure,
  expiringSoonMessage,
  type MessageContext,
} from './certificate-messages.ts';

export interface ClientCertificateLaunchDeps {
  readonly vault: Pick<CertificateVault, 'unlockForUse'>;
  readonly loadCheck: TlsLoadCheck;
  readonly platform: string;
  readonly vaultFolder: string;
  /** A notice to append for a failure kind; the CLI never relaunches, so it passes none. */
  readonly noticeFor?: (failureKind: string) => string | null;
}

/** A typed use failure whose message is already secret-free and one line. */
export class CertificateUseError extends Error {
  readonly failure: VaultFailureDetail;

  constructor(failure: VaultFailureDetail, message: string) {
    super(message);
    this.name = 'CertificateUseError';
    this.failure = failure;
  }
}

export function isCertificateUseError(
  value: unknown,
): value is CertificateUseError {
  return value instanceof CertificateUseError;
}

const DATE_LENGTH = 'YYYY-MM-DD'.length;

function refuse(
  deps: ClientCertificateLaunchDeps,
  failure: VaultFailureDetail,
  context: Partial<MessageContext>,
): CertificateUseError {
  const relaunchNotice = deps.noticeFor?.(failure.kind) ?? undefined;
  const text = describeVaultFailure(failure, {
    platform: deps.platform,
    vaultFolder: deps.vaultFolder,
    ...context,
    ...(relaunchNotice === undefined ? {} : { relaunchNotice }),
  });
  return new CertificateUseError(failure, text);
}

async function unlock(
  deps: ClientCertificateLaunchDeps,
  recording: Recording,
  assignment: CertificateAssignment,
) {
  try {
    return await deps.vault.unlockForUse(assignment.id);
  } catch (error) {
    if (!isVaultFailure(error)) throw error;
    throw refuse(deps, error.failure, { recording: recording.name });
  }
}

async function prepare(
  deps: ClientCertificateLaunchDeps,
  recording: Recording,
  assignment: CertificateAssignment,
): Promise<PreparedCertificate> {
  const { summary, pfxBase64, passphrase } = await unlock(
    deps,
    recording,
    assignment,
  );
  const { label } = summary;
  if (summary.status === 'expired') {
    throw refuse(
      deps,
      { kind: 'certificate-expired' },
      {
        label,
        expiredOn: summary.validTo.slice(0, DATE_LENGTH),
      },
    );
  }
  const loadFailure = deps.loadCheck.check(pfxBase64, passphrase);
  if (loadFailure !== null) throw refuse(deps, loadFailure, { label });
  const isExpiringSoon = summary.status === 'expiring-soon';
  return {
    handoff: { label, pfxBase64, passphrase, origins: assignment.origins },
    warnings: isExpiringSoon
      ? [expiringSoonMessage(label, summary.daysLeft)]
      : [],
  };
}

/** Unlocks the assigned certificate for a launch; unassigned recordings never touch the vault. */
export function createClientCertificateSource(
  deps: ClientCertificateLaunchDeps,
): ClientCertificateSource {
  return {
    handoffFor: (recording) =>
      recording.certificate === undefined
        ? Promise.resolve(null)
        : prepare(deps, recording, recording.certificate),
  };
}
