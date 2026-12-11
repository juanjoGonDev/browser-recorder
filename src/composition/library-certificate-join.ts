import type { CertificateVault } from '../certificate-vault/application/certificate-vault.ts';
import type { CertificateSummary } from '../certificate-vault/domain/certificate-summary.ts';
import type { RecordingListing } from '../script-library/application/ports/recording-repository.ts';
import type { RecordingSummary } from '../script-library/domain/recording-summary.ts';
import type { LibraryCertificateView } from '../tui/domain/app-views.ts';

/** A failed vault read is not repeated for this long: the library refreshes every 2 s. */
export const VAULT_FAILURE_MEMORY_MS = 30_000;

export interface LibraryCertificateJoinDeps {
  readonly vault: Pick<CertificateVault, 'list'>;
  /** A monotonic clock in milliseconds. */
  readonly now: () => number;
}

export type JoinCertificates = (
  listings: readonly RecordingListing[],
) => Promise<ReadonlyMap<string, LibraryCertificateView>>;

type AssignedSummary = RecordingSummary & {
  readonly certificateId: string;
  readonly certificateOrigins: readonly string[];
};

const isAssigned = (summary: RecordingSummary): summary is AssignedSummary =>
  summary.certificateId !== undefined &&
  summary.certificateOrigins !== undefined;

function assignedSummaries(
  listings: readonly RecordingListing[],
): AssignedSummary[] {
  return listings.flatMap((listing) =>
    listing.kind === 'valid' && isAssigned(listing.summary)
      ? [listing.summary]
      : [],
  );
}

function viewOf(
  summary: AssignedSummary,
  certificate: CertificateSummary | null | undefined,
): LibraryCertificateView {
  const base = {
    id: summary.certificateId,
    origins: summary.certificateOrigins,
  };
  if (certificate === undefined) {
    return { ...base, label: null, status: 'unknown', daysLeft: null };
  }
  if (certificate === null) {
    return { ...base, label: null, status: 'missing', daysLeft: null };
  }
  const { label, status, daysLeft } = certificate;
  return { ...base, label, status, daysLeft };
}

/**
 * Joins each assigned recording with its certificate: one `vault.list()` per
 * load, none when nothing is assigned. A failed read is remembered, so the
 * periodic refresh does not spawn the keystore helpers again and again.
 */
export function createLibraryCertificateJoin(
  deps: LibraryCertificateJoinDeps,
): JoinCertificates {
  let failedAt: number | null = null;

  const isRemembered = (): boolean =>
    failedAt !== null && deps.now() - failedAt < VAULT_FAILURE_MEMORY_MS;

  async function readVault(): Promise<
    ReadonlyMap<string, CertificateSummary> | undefined
  > {
    if (isRemembered()) return undefined;
    try {
      const entries = await deps.vault.list();
      failedAt = null;
      return new Map(entries.map((entry) => [entry.id, entry]));
    } catch {
      failedAt = deps.now();
      return undefined;
    }
  }

  return async (listings) => {
    const assigned = assignedSummaries(listings);
    const views = new Map<string, LibraryCertificateView>();
    if (assigned.length === 0) return views;
    const vault = await readVault();
    for (const summary of assigned) {
      const certificate =
        vault === undefined
          ? undefined
          : (vault.get(summary.certificateId) ?? null);
      views.set(summary.slug, viewOf(summary, certificate));
    }
    return views;
  };
}
