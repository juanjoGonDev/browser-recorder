import type {
  CertificateVault,
  UnlockedCertificate,
} from '../certificate-vault/application/certificate-vault.ts';
import type { TlsLoadCheck } from '../certificate-vault/application/ports/tls-load-check.ts';
import {
  isVaultFailure,
  type VaultFailureDetail,
} from '../certificate-vault/domain/vault-errors.ts';
import type { RecordingSink } from '../recording-capture/application/ports/recording-sink.ts';
import { deriveCertificateOrigins } from '../script-library/domain/derive-certificate-origins.ts';
import {
  MAX_CERTIFICATE_ORIGINS,
  mergeOrigins,
  type CertificateAssignment,
} from '../shared/domain/certificate-assignment.ts';
import type { ClientCertificateHandoff } from '../shared/domain/client-certificate.ts';
import type { Recording } from '../shared/domain/recording.ts';
import {
  describeVaultFailure,
  expiringSoonMessage,
  type MessageContext,
} from './certificate-messages.ts';
import type { RelaunchNotice } from './relaunch-tui.ts';
import { completeQuietly, type ServerTrust } from './server-trust-wiring.ts';

export interface RecordingCertificateDeps {
  readonly vault: Pick<CertificateVault, 'unlockForUse'>;
  readonly tlsCheck: TlsLoadCheck;
  /** The process environment; only `DEBUG` is read. */
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly messageContext: Pick<MessageContext, 'platform' | 'vaultFolder'>;
  readonly relaunchNotice: RelaunchNotice;
  /** Finds the intermediates the chosen servers omit; see `ServerTrust`. */
  readonly completeChains: ServerTrust['complete'];
}

export type PreparedRecordingCertificate =
  | {
      readonly isReady: true;
      readonly handoff: ClientCertificateHandoff;
      /** Shown to the user; the recording still starts. */
      readonly warning: string | null;
    }
  | {
      readonly isReady: false;
      readonly failure: VaultFailureDetail;
      /** Secret-free text for the failure. */
      readonly message: string;
    };

const DATE_LENGTH = 'YYYY-MM-DD'.length;

function refuse(
  deps: RecordingCertificateDeps,
  failure: VaultFailureDetail,
  context: Partial<MessageContext> = {},
): PreparedRecordingCertificate {
  const relaunchNotice = deps.relaunchNotice.noticeFor(failure.kind);
  const message = describeVaultFailure(failure, {
    ...deps.messageContext,
    ...context,
    ...(relaunchNotice === null ? {} : { relaunchNotice }),
  });
  return { isReady: false, failure, message };
}

async function unlock(
  deps: RecordingCertificateDeps,
  id: string,
): Promise<UnlockedCertificate | PreparedRecordingCertificate> {
  try {
    return await deps.vault.unlockForUse(id);
  } catch (error) {
    if (!isVaultFailure(error)) throw error;
    return refuse(deps, error.failure);
  }
}

const isRefusal = (
  value: UnlockedCertificate | PreparedRecordingCertificate,
): value is PreparedRecordingCertificate => 'isReady' in value;

/**
 * Everything a recording with a certificate needs before any browser opens.
 * DEBUG is checked first: Patchright's debug log prints the launch options,
 * pfx and passphrase included, so the certificate must not even be unlocked.
 */
export async function prepareRecordingCertificate(
  deps: RecordingCertificateDeps,
  choice: CertificateAssignment,
): Promise<PreparedRecordingCertificate> {
  const debug = deps.env['DEBUG'];
  if (debug !== undefined && debug !== '') {
    return refuse(deps, { kind: 'debug-logging-enabled' });
  }
  const unlocked = await unlock(deps, choice.id);
  if (isRefusal(unlocked)) return unlocked;
  const { summary, pfxBase64, passphrase } = unlocked;
  const context = {
    label: summary.label,
    expiredOn: summary.validTo.slice(0, DATE_LENGTH),
  };
  if (summary.status === 'expired') {
    return refuse(deps, { kind: 'certificate-expired' }, context);
  }
  const loadFailure = deps.tlsCheck.check(pfxBase64, passphrase);
  if (loadFailure !== null) return refuse(deps, loadFailure, context);
  const extraCaCertificates = await completeQuietly(
    deps.completeChains,
    choice.origins,
  );
  return {
    isReady: true,
    handoff: {
      label: summary.label,
      pfxBase64,
      passphrase,
      origins: choice.origins,
      extraCaCertificates,
    },
    warning:
      summary.status === 'expiring-soon'
        ? expiringSoonMessage(summary.label, summary.daysLeft)
        : null,
  };
}

const withoutRequests = (recording: Recording): Recording =>
  Object.fromEntries(
    Object.entries(recording).filter(([key]) => key !== 'certificateRequests'),
  ) as unknown as Recording;

/** Covered origins go first so the survivors, not the covered ones, fill the cap. */
function uncoveredRequests(
  requests: readonly string[],
  covered: readonly string[],
): readonly string[] {
  return requests
    .filter((origin) => !covered.includes(origin))
    .slice(0, MAX_CERTIFICATE_ORIGINS);
}

function withAssignment(
  recording: Recording,
  choice: CertificateAssignment | null,
): Recording {
  if (choice === null) return recording;
  return {
    ...recording,
    certificate: {
      id: choice.id,
      origins: mergeOrigins(
        choice.origins,
        deriveCertificateOrigins(recording),
      ),
    },
  };
}

/**
 * Adds the assignment to every save and keeps only the certificate requests
 * the assignment does not cover. The requests never extend the assignment.
 * A recording without requests passes through with its exact shape.
 */
export function withCertificateAssignment(
  sink: RecordingSink,
  choice: CertificateAssignment | null,
): RecordingSink {
  return {
    save: (recording) => {
      const assigned = withAssignment(recording, choice);
      if (recording.certificateRequests === undefined) {
        return sink.save(assigned);
      }
      const requests = uncoveredRequests(
        recording.certificateRequests,
        assigned.certificate?.origins ?? [],
      );
      if (requests.length === recording.certificateRequests.length) {
        return sink.save(assigned);
      }
      return sink.save(
        requests.length === 0
          ? withoutRequests(assigned)
          : { ...assigned, certificateRequests: requests },
      );
    },
  };
}
