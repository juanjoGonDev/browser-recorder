import { describe, expect, it } from 'vitest';

import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import type {
  AppState,
  CertificatesScreen,
} from '../../../src/tui/domain/app-state.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import { MAIN_MENU_ITEMS } from '../../../src/tui/domain/main-menu-items.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { certificateView } from '../../support/tui-fixtures.ts';

const ENTRIES = [
  certificateView('a', 'Alpha'),
  certificateView('b', 'Bravo'),
  certificateView('c', 'Charlie'),
];

function certificates(
  overrides: Partial<CertificatesScreen> = {},
): CertificatesScreen {
  return {
    kind: 'certificates',
    entries: ENTRIES,
    cursor: { selected: 0, top: 0 },
    mode: { kind: 'browse' },
    error: null,
    ...overrides,
  };
}

function on(screen: CertificatesScreen): AppState {
  return { ...initialState(), screen };
}

function reduce(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state);
}

function screenOf(state: AppState): CertificatesScreen {
  if (state.screen.kind !== 'certificates') throw new Error('not certificates');
  return state.screen;
}

const IMPORT_SOURCE = {
  kind: 'import-source',
  path: emptyField('/tmp/id.p12'),
  password: emptyField('hunter2'),
  focus: 'password',
} as const;

describe('src/tui/domain/reduce-certificates.ts', () => {
  it('lists Certificates in the main menu between Library and MCP', () => {
    const labels = MAIN_MENU_ITEMS.map((item) => item.label);
    expect(labels).toEqual([
      'New recording',
      'Library',
      'Certificates',
      'MCP',
      'Quit',
    ]);
  });

  it('opens an empty certificates screen when navigated to', () => {
    const state = reduce(initialState(), {
      type: 'navigate',
      target: 'certificates',
    });
    expect(state.screen).toEqual(certificates({ entries: [] }));
  });

  it('loads the entries and keeps the cursor inside them', () => {
    const start = on(certificates({ cursor: { selected: 2, top: 0 } }));
    const state = reduce(start, {
      type: 'certificates-loaded',
      entries: ENTRIES.slice(0, 1),
    });
    expect(screenOf(state).entries).toHaveLength(1);
    expect(screenOf(state).cursor.selected).toBe(0);
  });

  it('selects the entry named by selectId, for example after an import', () => {
    const state = reduce(on(certificates()), {
      type: 'certificates-loaded',
      entries: ENTRIES,
      selectId: 'c',
    });
    expect(screenOf(state).cursor.selected).toBe(2);
    const missing = reduce(on(certificates()), {
      type: 'certificates-loaded',
      entries: ENTRIES,
      selectId: 'zzz',
    });
    expect(screenOf(missing).cursor.selected).toBe(0);
  });

  it('moves the selection within the list', () => {
    const state = reduce(on(certificates()), {
      type: 'move-selection',
      delta: 1,
    });
    expect(screenOf(state).cursor.selected).toBe(1);
  });

  it('shows and clears an inline error', () => {
    const shown = reduce(on(certificates()), {
      type: 'certificates-error',
      message: 'boom',
    });
    expect(screenOf(shown).error).toBe('boom');
    const cleared = reduce(shown, {
      type: 'certificates-error',
      message: null,
    });
    expect(screenOf(cleared).error).toBeNull();
  });

  it.each([
    ['import-source', IMPORT_SOURCE],
    ['rename', { kind: 'rename', id: 'a', field: emptyField('Alpha') }],
  ] as const)('clears the error when %s is cancelled', (_name, mode) => {
    const state = reduce(
      on(
        certificates({
          mode,
          error: 'The password does not open this certificate.',
        }),
      ),
      { type: 'cancel-mode' },
    );
    expect(screenOf(state).error).toBeNull();
    expect(screenOf(state).mode).toEqual({ kind: 'browse' });
  });

  it('ignores certificate actions on another screen', () => {
    const state = initialState();
    expect(
      reduce(state, { type: 'certificates-loaded', entries: ENTRIES }),
    ).toBe(state);
  });

  describe('import step 1', () => {
    it('opens with empty fields focused on the path', () => {
      const state = reduce(on(certificates()), {
        type: 'begin-certificate-import',
      });
      expect(screenOf(state).mode).toEqual({
        kind: 'import-source',
        path: emptyField(),
        password: emptyField(),
        focus: 'path',
      });
    });

    it('types into the focused field and switches fields with tab', () => {
      const opened = reduce(on(certificates()), {
        type: 'begin-certificate-import',
      });
      const typed = reduce(
        opened,
        { type: 'edit-text', edit: { kind: 'insert', text: '/a.p12' } },
        { type: 'switch-field' },
        { type: 'edit-text', edit: { kind: 'insert', text: 'secret' } },
      );
      expect(screenOf(typed).mode).toMatchObject({
        path: { value: '/a.p12' },
        password: { value: 'secret' },
        focus: 'password',
      });
    });

    it('empties the password but keeps the path when it is cleared', () => {
      const state = reduce(on(certificates({ mode: IMPORT_SOURCE })), {
        type: 'import-password-cleared',
      });
      expect(screenOf(state).mode).toMatchObject({
        path: { value: '/tmp/id.p12' },
        password: { value: '', cursor: 0 },
      });
      expect(JSON.stringify(state)).not.toContain('hunter2');
    });

    it('leaves no password in state after cancel', () => {
      const state = reduce(on(certificates({ mode: IMPORT_SOURCE })), {
        type: 'cancel-mode',
      });
      expect(screenOf(state).mode).toEqual({ kind: 'browse' });
      expect(JSON.stringify(state)).not.toContain('hunter2');
    });

    it('leaves no password in state when the screen changes or quits', () => {
      const start = on(certificates({ mode: IMPORT_SOURCE }));
      const away = reduce(start, { type: 'navigate', target: 'main-menu' });
      expect(JSON.stringify(away)).not.toContain('hunter2');
      const quit = reduce(start, { type: 'quit' });
      expect(JSON.stringify(quit)).not.toContain('hunter2');
    });
  });

  describe('import step 2', () => {
    const inspected: AppAction = {
      type: 'import-inspected',
      token: 'tok',
      suggestedLabel: 'ANA GARCIA LOPEZ',
      preview: {
        commonName: 'ANA GARCIA LOPEZ',
        validTo: '2027-10-05T00:00:00.000Z',
        status: 'valid',
        daysLeft: 300,
      },
    };

    it('prefills an editable label and holds no password', () => {
      const state = reduce(
        on(certificates({ mode: IMPORT_SOURCE })),
        inspected,
      );
      expect(screenOf(state).mode).toMatchObject({
        kind: 'import-label',
        token: 'tok',
        label: emptyField('ANA GARCIA LOPEZ'),
      });
      expect(JSON.stringify(state)).not.toContain('hunter2');
      const edited = reduce(
        state,
        {
          type: 'edit-text',
          edit: { kind: 'clear-line' },
        },
        { type: 'edit-text', edit: { kind: 'insert', text: 'Work cert' } },
      );
      expect(screenOf(edited).mode).toMatchObject({
        label: { value: 'Work cert' },
      });
    });

    it('ignores an inspection that arrives after step 1 was left', () => {
      const state = on(certificates());
      expect(reduce(state, inspected)).toBe(state);
    });
  });

  describe('rename and delete', () => {
    it('renames any entry, prefilled with its current label', () => {
      const expired = certificateView('x', 'Old', {
        status: 'expired',
        daysLeft: 0,
      });
      const state = reduce(on(certificates({ entries: [expired] })), {
        type: 'begin-rename',
      });
      expect(screenOf(state).mode).toEqual({
        kind: 'rename',
        id: 'x',
        field: emptyField('Old'),
      });
      const typed = reduce(state, {
        type: 'edit-text',
        edit: { kind: 'insert', text: '!' },
      });
      expect(screenOf(typed).mode).toMatchObject({ field: { value: 'Old!' } });
    });

    it('does nothing to rename an empty list', () => {
      const state = on(certificates({ entries: [] }));
      expect(reduce(state, { type: 'begin-rename' })).toBe(state);
    });

    it('opens the delete prompt with the usage count and cancels it', () => {
      const opened = reduce(on(certificates()), {
        type: 'certificate-delete-requested',
        id: 'b',
        label: 'Bravo',
        assignedCount: 2,
      });
      expect(screenOf(opened).mode).toEqual({
        kind: 'confirm-delete',
        id: 'b',
        label: 'Bravo',
        assignedCount: 2,
      });
      const closed = reduce(opened, { type: 'cancel-mode' });
      expect(screenOf(closed).mode).toEqual({ kind: 'browse' });
    });
  });
});
