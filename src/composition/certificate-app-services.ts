import type { CertificateVault } from '../certificate-vault/application/certificate-vault.ts';
import { validateLabel } from '../certificate-vault/domain/certificate-label.ts';
import type { CertificateSummary } from '../certificate-vault/domain/certificate-summary.ts';
import {
  isVaultFailure,
  type VaultFailureDetail,
} from '../certificate-vault/domain/vault-errors.ts';
import { countCertificateUses } from '../script-library/application/count-certificate-uses.ts';
import type { LibraryService } from '../script-library/application/library-service.ts';
import { suggestCertificateOrigins } from '../script-library/domain/suggest-certificate-origins.ts';
import type { AppServices } from '../tui/application/ports/app-services.ts';
import type { CertificateView } from '../tui/domain/app-views.ts';
import {
  describeVaultFailure,
  type MessageContext,
} from './certificate-messages.ts';
import {
  createLibraryCertificateJoin,
  type JoinCertificates,
} from './library-certificate-join.ts';

type LibraryCertificateServices = Pick<
  AppServices['library'],
  'assignCertificate' | 'suggestedOrigins'
>;

export interface CertificateServices extends LibraryCertificateServices {
  readonly certificates: AppServices['certificates'];
  /** Slug -> the assigned certificate with its status, for the library rows. */
  readonly joinCertificates: JoinCertificates;
}

export interface CertificateServicesDeps {
  readonly vault: CertificateVault;
  readonly library: Pick<LibraryService, 'list' | 'load' | 'assignCertificate'>;
  readonly platform: string;
  readonly vaultFolder: string;
  /** A monotonic clock in milliseconds. */
  readonly now: () => number;
}

const DATE_LENGTH = 'YYYY-MM-DD'.length;

function toView(summary: CertificateSummary): CertificateView {
  const { id, label, commonName, validTo, status, daysLeft } = summary;
  return { id, label, commonName, validTo, status, daysLeft };
}

/** A typed vault failure becomes its secret-free text; anything else passes through. */
function explain(
  deps: CertificateServicesDeps,
  error: unknown,
  context: Partial<MessageContext> = {},
): Error {
  if (!isVaultFailure(error)) {
    return error instanceof Error ? error : new Error(String(error));
  }
  return new Error(
    describeVaultFailure(error.failure, {
      platform: deps.platform,
      vaultFolder: deps.vaultFolder,
      ...context,
    }),
  );
}

function guarded<Args extends unknown[], Result>(
  deps: CertificateServicesDeps,
  action: (...args: Args) => Promise<Result>,
  context: (...args: Args) => Partial<MessageContext> = () => ({}),
): (...args: Args) => Promise<Result> {
  return async (...args) => {
    try {
      return await action(...args);
    } catch (error) {
      throw explain(deps, error, context(...args));
    }
  };
}

function createCertificatePort(
  deps: CertificateServicesDeps,
): CertificateServices['certificates'] {
  const { vault, library } = deps;
  return {
    list: guarded(deps, async () => (await vault.list()).map(toView)),
    inspectImport: guarded(
      deps,
      async (request) => {
        const { token, suggestedLabel, preview } =
          await vault.prepareImport(request);
        return { token, suggestedLabel, preview };
      },
      (request) => ({ typedPath: request.path }),
    ),
    commitImport: guarded(deps, async (token, label) =>
      toView(await vault.commitImport(token, label)),
    ),
    discardImport: (token) => {
      vault.discardImport(token);
    },
    rename: guarded(deps, async (id, label) =>
      toView(await vault.rename(id, label)),
    ),
    remove: guarded(deps, (id) => vault.remove(id)),
    countAssigned: async (id) => countCertificateUses(await library.list(), id),
    validateLabel: (label) => {
      const check = validateLabel(label, []);
      if (check.isValid) return null;
      return describeVaultFailure(
        { kind: 'invalid-label', problem: check.problem, label },
        { platform: deps.platform, vaultFolder: deps.vaultFolder },
      );
    },
  };
}

async function assertAssignable(
  deps: CertificateServicesDeps,
  slug: string,
  id: string,
): Promise<void> {
  const [entries, recording] = await Promise.all([
    deps.vault.list(),
    deps.library.load(slug),
  ]);
  const entry = entries.find((candidate) => candidate.id === id);
  const failure: VaultFailureDetail | null =
    entry === undefined
      ? { kind: 'certificate-missing' }
      : entry.status === 'expired'
        ? { kind: 'certificate-expired' }
        : null;
  if (failure === null) return;
  throw new Error(
    describeVaultFailure(failure, {
      platform: deps.platform,
      vaultFolder: deps.vaultFolder,
      recording: recording.name,
      ...(entry === undefined
        ? {}
        : {
            label: entry.label,
            expiredOn: entry.validTo.slice(0, DATE_LENGTH),
          }),
    }),
  );
}

/** The TUI's certificate services: everything the screens and the library `c` picker need. */
export function createCertificateServices(
  deps: CertificateServicesDeps,
): CertificateServices {
  return {
    certificates: createCertificatePort(deps),
    joinCertificates: createLibraryCertificateJoin({
      vault: deps.vault,
      now: deps.now,
    }),
    suggestedOrigins: async (slug) =>
      suggestCertificateOrigins(await deps.library.load(slug)),
    assignCertificate: guarded(deps, async (slug, assignment) => {
      if (assignment !== null) {
        await assertAssignable(deps, slug, assignment.id);
      }
      await deps.library.assignCertificate(slug, assignment);
    }),
  };
}
