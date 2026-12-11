import { isWithinFileLimit } from '../domain/file-limits.ts';
import {
  findByFingerprint,
  type VaultContents,
  type VaultEntry,
} from '../domain/vault-contents.ts';
import {
  computeStatus,
  type CertificateStatus,
} from '../domain/certificate-status.ts';
import { validateLabel } from '../domain/certificate-label.ts';
import {
  summarizeEntry,
  type CertificateSummary,
} from '../domain/certificate-summary.ts';
import type { InspectedCertificate } from '../domain/inspection-result.ts';
import { normalizeTypedPath } from '../domain/typed-path.ts';
import { parseSubjectFields } from '../domain/subject-fields.ts';
import { suggestLabel } from '../domain/suggest-label.ts';
import { VaultFailure } from '../domain/vault-errors.ts';
import type { CertificateFileReader } from './ports/certificate-file-reader.ts';
import type { CertificateInspector } from './ports/certificate-inspector.ts';
import type { VaultCrypto } from './ports/vault-crypto.ts';
import type {
  PendingImportEntry,
  PendingImportSlot,
} from './pending-import.ts';
import type { VaultStore } from './vault-store.ts';

export interface ImportDeps {
  readonly store: VaultStore;
  readonly slot: PendingImportSlot;
  readonly inspector: CertificateInspector;
  readonly reader: CertificateFileReader;
  readonly crypto: Pick<VaultCrypto, 'newId'>;
  readonly now: () => Date;
  readonly home: string;
  readonly platform: string;
}

/** What step 1 hands back: no secret, only the token that stands for it. */
export interface PendingImport {
  readonly token: string;
  readonly suggestedLabel: string;
  readonly preview: {
    readonly commonName: string;
    readonly validTo: string;
    readonly status: CertificateStatus;
    readonly daysLeft: number;
  };
}

export interface ImportRequest {
  readonly path: string;
  readonly password: string;
}

function assertNotDuplicate(
  contents: VaultContents,
  inspection: InspectedCertificate,
): void {
  const existing = findByFingerprint(
    contents.entries,
    inspection.fingerprint256,
  );
  if (existing !== undefined) {
    throw new VaultFailure({ kind: 'duplicate', label: existing.label });
  }
}

async function inspectFile(
  deps: ImportDeps,
  request: ImportRequest,
): Promise<{ pfxBase64: string; inspection: InspectedCertificate }> {
  const path = normalizeTypedPath(request.path, deps.home, deps.platform);
  const pfxBase64 = await deps.reader.read(path);
  if (!isWithinFileLimit(pfxBase64)) {
    throw new VaultFailure({ kind: 'file-too-large' });
  }
  const inspection = await deps.inspector.inspect(pfxBase64, request.password);
  if (inspection.kind !== 'ok')
    throw new VaultFailure({ kind: inspection.kind });
  return { pfxBase64, inspection };
}

/** Step 1: every inspection failure surfaces here, before a label is asked. */
export async function prepareImport(
  deps: ImportDeps,
  request: ImportRequest,
): Promise<PendingImport> {
  deps.slot.clear();
  const { pfxBase64, inspection } = await inspectFile(deps, request);
  const contents = await deps.store.load();
  assertNotDuplicate(contents, inspection);
  const labels = contents.entries.map((entry) => entry.label);
  const { status, daysLeft } = computeStatus(inspection.validTo, deps.now());
  const token = deps.slot.put({
    pfxBase64,
    passphrase: request.password,
    inspection,
  });
  return {
    token,
    suggestedLabel: suggestLabel(inspection.subject, labels),
    preview: {
      commonName: parseSubjectFields(inspection.subject).commonName ?? '',
      validTo: inspection.validTo,
      status,
      daysLeft,
    },
  };
}

function buildEntry(
  deps: ImportDeps,
  pending: PendingImportEntry,
  label: string,
): VaultEntry {
  const { inspection } = pending;
  return {
    id: deps.crypto.newId(),
    label,
    subject: inspection.subject,
    commonName: parseSubjectFields(inspection.subject).commonName ?? '',
    issuer: inspection.issuer,
    validFrom: inspection.validFrom,
    validTo: inspection.validTo,
    fingerprint256: inspection.fingerprint256,
    importedAt: deps.now().toISOString(),
    pfx: pending.pfxBase64,
    passphrase: pending.passphrase,
  };
}

/** Step 2: validates the label, ensures the key, re-checks and stores. */
export async function commitImport(
  deps: ImportDeps,
  token: string,
  label: string,
): Promise<CertificateSummary> {
  const pending = deps.slot.get(token);
  const entry = await deps.store.update((contents) => {
    const check = validateLabel(
      label,
      contents.entries.map((other) => other.label),
    );
    if (!check.isValid) {
      throw new VaultFailure({
        kind: 'invalid-label',
        problem: check.problem,
        label,
      });
    }
    assertNotDuplicate(contents, pending.inspection);
    const created = buildEntry(deps, pending, check.label);
    return {
      next: { entries: [...contents.entries, created] },
      result: created,
    };
  });
  deps.slot.clear();
  return summarizeEntry(entry, deps.now());
}
