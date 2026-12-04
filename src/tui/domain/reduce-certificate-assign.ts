import type {
  AppState,
  AssignCertificateMode,
  LibraryScreen,
} from './app-state.ts';
import type { CertificateView, LibraryCertificateView } from './app-views.ts';
import {
  chosenCertificate,
  cycleCertificate,
  preselectPicker,
} from './certificate-picker.ts';
import type { TextEdit } from './intent.ts';
import { onLibrary } from './reduce-library.ts';
import { applyEdit } from './text-input.ts';

type ModeUpdate = (mode: AssignCertificateMode) => AssignCertificateMode;

/** Applies `update` only while the library is assigning a certificate. */
function onAssign(state: AppState, update: ModeUpdate): AppState {
  return onLibrary(state, (screen) =>
    screen.mode.kind === 'assign-certificate'
      ? { ...screen, error: null, mode: update(screen.mode) }
      : screen,
  );
}

function openFor(
  screen: LibraryScreen,
  request: {
    readonly slug: string;
    readonly certificates: readonly CertificateView[];
    readonly current: LibraryCertificateView | undefined;
    readonly suggestedOrigins: readonly string[];
  },
): LibraryScreen {
  const { picker, notice } = preselectPicker({
    certificates: request.certificates,
    current: request.current,
    suggested: request.suggestedOrigins,
  });
  return {
    ...screen,
    error: null,
    mode: {
      kind: 'assign-certificate',
      slug: request.slug,
      hasAssignment: request.current !== undefined,
      focus: 'certificate',
      notice,
      ...picker,
    },
  };
}

export function certificateAssignOpened(
  state: AppState,
  request: Parameters<typeof openFor>[1],
): AppState {
  return onLibrary(state, (screen) => openFor(screen, request));
}

export function cycleAssignCertificate(
  state: AppState,
  delta: number,
): AppState {
  return onAssign(state, (mode) =>
    mode.focus === 'certificate' ? cycleCertificate(mode, delta) : mode,
  );
}

export function switchAssignField(state: AppState): AppState {
  return onAssign(state, (mode) => ({
    ...mode,
    focus:
      mode.focus === 'certificate' && chosenCertificate(mode) !== null
        ? 'origins'
        : 'certificate',
  }));
}

export function editAssignOrigins(state: AppState, edit: TextEdit): AppState {
  return onAssign(state, (mode) =>
    mode.focus === 'origins'
      ? { ...mode, origins: applyEdit(mode.origins, edit) }
      : mode,
  );
}
