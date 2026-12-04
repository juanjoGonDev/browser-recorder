import type {
  AppState,
  CertificatesMode,
  CertificatesScreen,
} from './app-state.ts';
import type { CertificatePreviewView, CertificateView } from './app-views.ts';
import type { TextEdit } from './intent.ts';
import { moveCursor, pageCursor, refitCursor } from './list-window.ts';
import { applyEdit, emptyField } from './text-input.ts';

type ScreenUpdate = (screen: CertificatesScreen) => CertificatesScreen;
type ModeUpdate<K extends CertificatesMode['kind']> = (
  mode: Extract<CertificatesMode, { kind: K }>,
) => CertificatesMode;

export function onCertificates(
  state: AppState,
  update: ScreenUpdate,
): AppState {
  if (state.screen.kind !== 'certificates') return state;
  const next = update(state.screen);
  return next === state.screen ? state : { ...state, screen: next };
}

/** Applies `update` only while the screen is in a `kind` mode. */
function onMode<K extends CertificatesMode['kind']>(
  state: AppState,
  kind: K,
  update: ModeUpdate<K>,
): AppState {
  return onCertificates(state, (screen) =>
    screen.mode.kind === kind
      ? {
          ...screen,
          mode: update(screen.mode as Extract<CertificatesMode, { kind: K }>),
        }
      : screen,
  );
}

export function blankCertificates(): CertificatesScreen {
  return {
    kind: 'certificates',
    entries: [],
    cursor: { selected: 0, top: 0 },
    mode: { kind: 'browse' },
    error: null,
  };
}

export function certificatesLoaded(
  state: AppState,
  entries: readonly CertificateView[],
  selectId: string | undefined,
): AppState {
  return onCertificates(state, (screen) => {
    const found = entries.findIndex((entry) => entry.id === selectId);
    const wanted = found < 0 ? screen.cursor.selected : found;
    return {
      ...screen,
      entries,
      cursor: refitCursor(
        { selected: wanted, top: screen.cursor.top },
        { count: entries.length, rows: state.listRows },
      ),
    };
  });
}

export function certificatesError(
  state: AppState,
  message: string | null,
): AppState {
  return onCertificates(state, (screen) => ({ ...screen, error: message }));
}

export function beginCertificateImport(state: AppState): AppState {
  return onCertificates(state, (screen) => ({
    ...screen,
    error: null,
    mode: {
      kind: 'import-source',
      path: emptyField(),
      password: emptyField(),
      focus: 'path',
    },
  }));
}

/** Runs before the inspection starts, so the secret never outlives the call. */
export function importPasswordCleared(state: AppState): AppState {
  return onMode(state, 'import-source', (mode) => ({
    ...mode,
    password: emptyField(),
  }));
}

export function importInspected(
  state: AppState,
  inspection: {
    readonly token: string;
    readonly suggestedLabel: string;
    readonly preview: CertificatePreviewView;
  },
): AppState {
  return onMode(state, 'import-source', () => ({
    kind: 'import-label',
    token: inspection.token,
    label: emptyField(inspection.suggestedLabel),
    preview: inspection.preview,
  }));
}

export function beginCertificateRename(state: AppState): AppState {
  return onCertificates(state, (screen) => {
    const selected = screen.entries[screen.cursor.selected];
    if (selected === undefined) return screen;
    return {
      ...screen,
      error: null,
      mode: {
        kind: 'rename',
        id: selected.id,
        field: emptyField(selected.label),
      },
    };
  });
}

export function certificateDeleteRequested(
  state: AppState,
  request: { id: string; label: string; assignedCount: number },
): AppState {
  const { id, label, assignedCount } = request;
  return onCertificates(state, (screen) => ({
    ...screen,
    error: null,
    mode: { kind: 'confirm-delete', id, label, assignedCount },
  }));
}

export function cancelCertificatesMode(state: AppState): AppState {
  return onCertificates(state, (screen) => ({
    ...screen,
    error: null,
    mode: { kind: 'browse' },
  }));
}

/** Leaving the app or the screen must not keep a typed password around. */
export function dropImportSecrets(state: AppState): AppState {
  return onMode(state, 'import-source', () => ({ kind: 'browse' }));
}

export function switchImportField(state: AppState): AppState {
  return onMode(state, 'import-source', (mode) => ({
    ...mode,
    focus: mode.focus === 'path' ? 'password' : 'path',
  }));
}

function editMode(mode: CertificatesMode, edit: TextEdit): CertificatesMode {
  switch (mode.kind) {
    case 'import-source': {
      const key = mode.focus;
      return { ...mode, [key]: applyEdit(mode[key], edit) };
    }
    case 'import-label':
      return { ...mode, label: applyEdit(mode.label, edit) };
    case 'rename':
      return { ...mode, field: applyEdit(mode.field, edit) };
    case 'browse':
    case 'confirm-delete':
      return mode;
  }
}

export function editCertificates(state: AppState, edit: TextEdit): AppState {
  return onCertificates(state, (screen) => ({
    ...screen,
    error: null,
    mode: editMode(screen.mode, edit),
  }));
}

export function moveCertificates(state: AppState, delta: number): AppState {
  return onCertificates(state, (screen) => ({
    ...screen,
    cursor: moveCursor(screen.cursor, delta, {
      count: screen.entries.length,
      rows: state.listRows,
    }),
  }));
}

export function pageCertificates(
  state: AppState,
  direction: 'up' | 'down',
): AppState {
  return onCertificates(state, (screen) => ({
    ...screen,
    cursor: pageCursor(screen.cursor, direction, {
      count: screen.entries.length,
      rows: state.listRows,
    }),
  }));
}

export function resizeCertificates(
  state: AppState,
  listRows: number,
): AppState {
  return onCertificates(state, (screen) => ({
    ...screen,
    cursor: refitCursor(screen.cursor, {
      count: screen.entries.length,
      rows: listRows,
    }),
  }));
}
