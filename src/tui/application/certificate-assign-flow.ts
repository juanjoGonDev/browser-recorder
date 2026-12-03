import type { AssignCertificateMode } from '../domain/app-state.ts';
import type { LibraryEntryView } from '../domain/app-views.ts';
import { resolveAssignment } from '../domain/certificate-picker.ts';
import { messageOf, type ControllerDeps } from './controller-deps.ts';

type ValidEntry = Extract<LibraryEntryView, { kind: 'valid' }>;

export interface CertificateAssignFlow {
  /** Opens the picker on `entry`; a vault failure shows inline instead. */
  begin(entry: ValidEntry): Promise<void>;
  /** Saves the picker; `true` when the recording changed on disk. */
  save(mode: AssignCertificateMode): Promise<boolean>;
}

export function createCertificateAssignFlow(
  deps: ControllerDeps,
): CertificateAssignFlow {
  return {
    async begin(entry) {
      const { store, services } = deps;
      try {
        const certificates = await services.certificates.list();
        const suggestedOrigins =
          entry.certificate === undefined
            ? await services.library.suggestedOrigins(entry.slug)
            : [];
        store.dispatch({
          type: 'certificate-assign-opened',
          slug: entry.slug,
          certificates,
          current: entry.certificate,
          suggestedOrigins,
        });
      } catch (error) {
        store.dispatch({ type: 'library-error', message: messageOf(error) });
      }
    },
    save: (mode) => saveAssignment(deps, mode),
  };
}

async function saveAssignment(
  deps: ControllerDeps,
  mode: AssignCertificateMode,
): Promise<boolean> {
  const { store, services } = deps;
  const outcome = resolveAssignment(mode);
  if (outcome.kind === 'error') {
    store.dispatch({ type: 'library-error', message: outcome.message });
    return false;
  }
  if (outcome.assignment === null && !mode.hasAssignment) {
    store.dispatch({ type: 'cancel-mode' });
    return false;
  }
  try {
    await services.library.assignCertificate(mode.slug, outcome.assignment);
    store.dispatch({ type: 'cancel-mode' });
    return true;
  } catch (error) {
    store.dispatch({ type: 'library-error', message: messageOf(error) });
    return false;
  }
}
