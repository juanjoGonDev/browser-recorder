import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { KeyInput } from '../../../src/tui/domain/key-input.ts';
import type {
  AppState,
  LibraryScreen,
  RecordingScreen,
  Screen,
} from '../../../src/tui/domain/app-state.ts';
import type { Intent } from '../../../src/tui/domain/intent.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import { keymap } from '../../../src/tui/domain/keymap.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import {
  BRAVE_CHOICE,
  BUNDLED_CHOICE,
  WINDOW_DISPLAY,
} from '../../support/browser-fixtures.ts';
import {
  mcpView,
  newRecordingScreen,
  recordingScreen,
} from '../../support/tui-fixtures.ts';

function named(name: string, modifiers: Partial<KeyInput> = {}): KeyInput {
  return {
    name,
    sequence: name,
    ctrl: false,
    meta: false,
    shift: false,
    ...modifiers,
  };
}

function char(text: string): KeyInput {
  return { name: null, sequence: text, ctrl: false, meta: false, shift: false };
}

function on(screen: Screen): AppState {
  return { ...initialState(), screen };
}

const recording: RecordingScreen = recordingScreen({ browser: BRAVE_CHOICE });

const library: LibraryScreen = {
  kind: 'library',
  entries: [],
  cursor: { selected: 0, top: 0 },
  mode: { kind: 'browse' },
  error: null,
  certificateNotice: null,
  timing: RECORDED_TIMING,
};

function press(state: AppState, key: KeyInput): Intent | null {
  return keymap(state, key);
}

describe('src/tui/domain/keymap.ts', () => {
  it('quits on Ctrl+C from every screen', () => {
    const ctrlC = named('c', { ctrl: true });
    for (const screen of [initialState().screen, recording, library]) {
      expect(press(on(screen), ctrlC)).toEqual({ kind: 'quit' });
    }
  });

  describe('setup', () => {
    const failed = on({
      kind: 'setup',
      phase: 'failed',
      lines: [],
      manualCommand: 'x',
      exitCode: 1,
      browsers: [],
    });

    it('retries on Enter only after a failure and quits on q', () => {
      expect(press(failed, named('return'))).toEqual({ kind: 'retry-setup' });
      expect(press(initialState(), named('return'))).toBeNull();
      expect(press(failed, char('q'))).toEqual({ kind: 'quit' });
    });

    it('opens the main menu from a failed setup only when another browser exists', () => {
      const withBrave = on({
        kind: 'setup',
        phase: 'failed',
        lines: [],
        manualCommand: 'x',
        exitCode: 1,
        browsers: ['Brave'],
      });
      expect(press(withBrave, char('m'))).toEqual({
        kind: 'open',
        target: 'main-menu',
      });
      expect(press(failed, char('m'))).toBeNull();
    });

    it('opens the library from a failed setup only', () => {
      expect(press(failed, char('l'))).toEqual({
        kind: 'open',
        target: 'library',
      });
      expect(press(initialState(), char('l'))).toBeNull();
    });
  });

  describe('main menu', () => {
    const menu = on({ kind: 'main-menu', selected: 0 });

    it('moves with arrows and vim keys, activates with Enter, quits with q', () => {
      expect(press(menu, named('down'))).toEqual({
        kind: 'move-selection',
        delta: 1,
      });
      expect(press(menu, char('j'))).toEqual({
        kind: 'move-selection',
        delta: 1,
      });
      expect(press(menu, named('up'))).toEqual({
        kind: 'move-selection',
        delta: -1,
      });
      expect(press(menu, char('k'))).toEqual({
        kind: 'move-selection',
        delta: -1,
      });
      expect(press(menu, named('return'))).toEqual({ kind: 'activate' });
      expect(press(menu, char('q'))).toEqual({ kind: 'quit' });
      expect(press(menu, char('z'))).toBeNull();
    });
  });

  describe('new recording form', () => {
    const form = on(newRecordingScreen());

    it('edits text with typing, backspace, arrows and Ctrl+U', () => {
      expect(press(form, char('q'))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'insert', text: 'q' },
      });
      expect(press(form, named('backspace'))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'backspace' },
      });
      expect(press(form, named('left'))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'move', direction: 'left' },
      });
      expect(press(form, named('right'))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'move', direction: 'right' },
      });
      expect(press(form, named('u', { ctrl: true }))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'clear-line' },
      });
    });

    it('switches fields, submits and goes back', () => {
      expect(press(form, named('tab'))).toEqual({ kind: 'switch-field' });
      expect(press(form, named('down'))).toEqual({ kind: 'switch-field' });
      expect(press(form, named('up'))).toEqual({ kind: 'switch-field' });
      expect(press(form, named('return'))).toEqual({ kind: 'submit' });
      expect(press(form, named('escape'))).toEqual({ kind: 'cancel' });
    });

    it('cycles the option with the arrow keys on a picker', () => {
      for (const focus of ['browser', 'profile'] as const) {
        const picker = on(newRecordingScreen({ focus }));
        expect(press(picker, named('right'))).toEqual({
          kind: 'cycle-option',
          delta: 1,
        });
        expect(press(picker, named('left'))).toEqual({
          kind: 'cycle-option',
          delta: -1,
        });
        expect(press(picker, named('tab'))).toEqual({ kind: 'switch-field' });
        expect(press(picker, named('return'))).toEqual({ kind: 'submit' });
      }
    });

    it('does not turn typed characters into text on a picker', () => {
      const picker = on(newRecordingScreen({ focus: 'browser' }));
      expect(press(picker, char('x'))).toBeNull();
      expect(press(picker, named('backspace'))).toBeNull();
    });

    it('does not insert modified keys or named keys as text', () => {
      expect(press(form, named('x', { meta: true }))).toBeNull();
      expect(press(form, named('f5'))).toBeNull();
    });
  });

  describe('recording', () => {
    it('stops with s and asks before discarding with x', () => {
      expect(press(on(recording), char('s'))).toEqual({
        kind: 'stop-recording',
      });
      expect(press(on(recording), char('x'))).toEqual({
        kind: 'request-discard',
      });
      expect(press(on(recording), char('z'))).toBeNull();
    });

    it('defaults the discard prompt to no', () => {
      const asking = on({ ...recording, isConfirmingDiscard: true });
      expect(press(asking, char('y'))).toEqual({
        kind: 'answer-confirm',
        isYes: true,
      });
      expect(press(asking, char('n'))).toEqual({
        kind: 'answer-confirm',
        isYes: false,
      });
      expect(press(asking, named('return'))).toEqual({
        kind: 'answer-confirm',
        isYes: false,
      });
      expect(press(asking, named('escape'))).toEqual({
        kind: 'answer-confirm',
        isYes: false,
      });
      expect(press(asking, char('s'))).toBeNull();
    });

    it('answers a confirm dialog with a and d', () => {
      const dialog = on({
        ...recording,
        pendingDialog: {
          dialogType: 'confirm',
          message: 'Sure?',
          defaultValue: '',
        },
      });
      expect(press(dialog, char('a'))).toEqual({
        kind: 'respond-dialog',
        action: 'accept',
      });
      expect(press(dialog, char('d'))).toEqual({
        kind: 'respond-dialog',
        action: 'dismiss',
      });
      expect(press(dialog, char('s'))).toBeNull();
    });

    it('lets the user type the answer of a prompt dialog', () => {
      const prompt = on({
        ...recording,
        pendingDialog: {
          dialogType: 'prompt',
          message: 'Name?',
          defaultValue: '',
        },
      });
      expect(press(prompt, char('a'))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'insert', text: 'a' },
      });
      expect(press(prompt, named('return'))).toEqual({
        kind: 'respond-dialog',
        action: 'accept',
      });
      expect(press(prompt, named('escape'))).toEqual({
        kind: 'respond-dialog',
        action: 'dismiss',
      });
    });

    it('ignores keys while stopping', () => {
      expect(
        press(on({ ...recording, isStopping: true }), char('s')),
      ).toBeNull();
    });
  });

  describe('library', () => {
    it('navigates and triggers the actions', () => {
      const browse = on(library);
      expect(press(browse, named('down'))).toEqual({
        kind: 'move-selection',
        delta: 1,
      });
      expect(press(browse, named('pagedown'))).toEqual({
        kind: 'page-selection',
        direction: 'down',
      });
      expect(press(browse, named('pageup'))).toEqual({
        kind: 'page-selection',
        direction: 'up',
      });
      expect(press(browse, named('return'))).toEqual({
        kind: 'replay-selected',
      });
      expect(press(browse, char('p'))).toEqual({ kind: 'replay-selected' });
      expect(press(browse, char('t'))).toEqual({ kind: 'show-timeline' });
      expect(press(browse, char('r'))).toEqual({ kind: 'begin-rename' });
      expect(press(browse, char('d'))).toEqual({ kind: 'begin-delete' });
      expect(press(browse, char('n'))).toEqual({
        kind: 'open',
        target: 'new-recording',
      });
      expect(press(browse, named('escape'))).toEqual({
        kind: 'open',
        target: 'main-menu',
      });
      expect(press(browse, char('q'))).toEqual({ kind: 'quit' });
    });

    it('starts a browser change with b while browsing only', () => {
      expect(press(on(library), char('b'))).toEqual({
        kind: 'begin-browser-change',
      });
      const rename = on({
        ...library,
        mode: { kind: 'rename', field: emptyField('a') },
      });
      expect(press(rename, char('b'))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'insert', text: 'b' },
      });
      const confirm = on({ ...library, mode: { kind: 'confirm-delete' } });
      expect(press(confirm, char('b'))).toBeNull();
    });

    it('drives the browser change with the picker keys', () => {
      const change = on({
        ...library,
        mode: {
          kind: 'change-browser',
          slug: 'a',
          current: BRAVE_CHOICE,
          focus: 'browser',
          browsers: null,
          browserIndex: 0,
          profileIndex: 0,
        },
      });
      expect(press(change, named('tab'))).toEqual({ kind: 'switch-field' });
      expect(press(change, named('down'))).toEqual({ kind: 'switch-field' });
      expect(press(change, named('left'))).toEqual({
        kind: 'cycle-option',
        delta: -1,
      });
      expect(press(change, named('right'))).toEqual({
        kind: 'cycle-option',
        delta: 1,
      });
      expect(press(change, named('return'))).toEqual({ kind: 'submit' });
      expect(press(change, named('escape'))).toEqual({ kind: 'cancel' });
      expect(press(change, char('b'))).toBeNull();
      expect(press(change, char('q'))).toBeNull();
    });

    it('toggles the replay timing with h while browsing only', () => {
      expect(press(on(library), char('h'))).toEqual({ kind: 'toggle-timing' });
      const rename = on({
        ...library,
        mode: { kind: 'rename', field: emptyField('a') },
      });
      expect(press(rename, char('h'))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'insert', text: 'h' },
      });
    });

    it('edits the name inline while renaming', () => {
      const rename = on({
        ...library,
        mode: { kind: 'rename', field: emptyField('a') },
      });
      expect(press(rename, char('q'))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'insert', text: 'q' },
      });
      expect(press(rename, named('return'))).toEqual({ kind: 'submit' });
      expect(press(rename, named('escape'))).toEqual({ kind: 'cancel' });
    });

    it('never deletes without an explicit y', () => {
      const confirm = on({ ...library, mode: { kind: 'confirm-delete' } });
      expect(press(confirm, char('y'))).toEqual({
        kind: 'answer-confirm',
        isYes: true,
      });
      expect(press(confirm, char('n'))).toEqual({
        kind: 'answer-confirm',
        isYes: false,
      });
      expect(press(confirm, named('return'))).toEqual({
        kind: 'answer-confirm',
        isYes: false,
      });
      expect(press(confirm, named('escape'))).toEqual({
        kind: 'answer-confirm',
        isYes: false,
      });
      expect(press(confirm, char('q'))).toBeNull();
    });
  });

  describe('timeline and replay', () => {
    const timeline = on({
      kind: 'timeline',
      recording: {
        schemaVersion: 2,
        name: 'n',
        slug: 'n',
        startUrl: null,
        createdAt: '',
        updatedAt: '',
        status: 'complete',
        durationMs: 0,
        display: WINDOW_DISPLAY,
        browser: BUNDLED_CHOICE,
        events: [],
      },
      cursor: { selected: 0, top: 0 },
    });
    const replay = (status: 'running' | 'succeeded'): AppState =>
      on({
        kind: 'replay',
        browser: BRAVE_CHOICE,
        warnings: [],
        name: 'n',
        events: [],
        timing: RECORDED_TIMING,
        startedAtMs: 0,
        view: {
          status,
          steps: [],
          errorMessage: null,
          warnings: [],
          runDirectory: null,
        },
      });

    it('scrolls the timeline and goes back with Escape', () => {
      expect(press(timeline, named('up'))).toEqual({
        kind: 'move-selection',
        delta: -1,
      });
      expect(press(timeline, named('pagedown'))).toEqual({
        kind: 'page-selection',
        direction: 'down',
      });
      expect(press(timeline, named('escape'))).toEqual({ kind: 'cancel' });
    });

    it('cancels a running replay and leaves a finished one', () => {
      expect(press(replay('running'), char('c'))).toEqual({
        kind: 'cancel-replay',
      });
      expect(press(replay('running'), named('escape'))).toEqual({
        kind: 'cancel-replay',
      });
      expect(press(replay('succeeded'), named('escape'))).toEqual({
        kind: 'cancel',
      });
      expect(press(replay('succeeded'), char('c'))).toBeNull();
    });
  });
});

describe('src/tui/domain/keymap.ts certificates screen', () => {
  const entries = [{ id: 'a' }] as never;
  const base = {
    kind: 'certificates',
    entries,
    cursor: { selected: 0, top: 0 },
    error: null,
  } as const;
  const browse = on({ ...base, mode: { kind: 'browse' } });

  it('maps the list keys and the certificate actions', () => {
    expect(press(browse, char('i'))).toEqual({ kind: 'begin-import' });
    expect(press(browse, char('r'))).toEqual({ kind: 'begin-rename' });
    expect(press(browse, char('d'))).toEqual({ kind: 'begin-delete' });
    expect(press(browse, named('down'))).toEqual({
      kind: 'move-selection',
      delta: 1,
    });
    expect(press(browse, named('escape'))).toEqual({
      kind: 'open',
      target: 'main-menu',
    });
  });

  it('edits the fields of import step 1 and never maps shortcuts there', () => {
    const source = on({
      ...base,
      mode: {
        kind: 'import-source',
        path: { value: '', cursor: 0 },
        password: { value: '', cursor: 0 },
        focus: 'path',
      },
    });
    expect(press(source, char('i'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'i' },
    });
    expect(press(source, named('tab'))).toEqual({ kind: 'switch-field' });
    expect(press(source, named('return'))).toEqual({ kind: 'submit' });
    expect(press(source, named('escape'))).toEqual({ kind: 'cancel' });
  });

  it('edits the label of step 2 and the rename field', () => {
    const label = on({
      ...base,
      mode: {
        kind: 'import-label',
        token: 't',
        label: { value: '', cursor: 0 },
        preview: {
          commonName: 'x',
          validTo: '2027-01-01T00:00:00.000Z',
          status: 'valid',
          daysLeft: 1,
        },
      },
    });
    const rename = on({
      ...base,
      mode: { kind: 'rename', id: 'a', field: { value: '', cursor: 0 } },
    });
    for (const state of [label, rename]) {
      expect(press(state, char('r'))).toEqual({
        kind: 'edit-text',
        edit: { kind: 'insert', text: 'r' },
      });
      expect(press(state, named('return'))).toEqual({ kind: 'submit' });
      expect(press(state, named('escape'))).toEqual({ kind: 'cancel' });
    }
  });

  it('answers the delete prompt: only y confirms', () => {
    const confirm = on({
      ...base,
      mode: { kind: 'confirm-delete', id: 'a', label: 'A', assignedCount: 0 },
    });
    expect(press(confirm, char('y'))).toEqual({
      kind: 'answer-confirm',
      isYes: true,
    });
    for (const key of [char('n'), named('return'), named('escape')]) {
      expect(press(confirm, key)).toEqual({
        kind: 'answer-confirm',
        isYes: false,
      });
    }
  });
});

describe('src/tui/domain/keymap.ts library certificate action', () => {
  const browse = on(library);

  it('binds c to the certificate picker in the library', () => {
    expect(press(browse, char('c'))).toEqual({
      kind: 'begin-certificate-assign',
    });
  });

  it('cycles the certificate and edits the origins in the picker', () => {
    const assign = (focus: 'certificate' | 'origins') =>
      on({
        ...library,
        mode: {
          kind: 'assign-certificate',
          slug: 'a',
          hasAssignment: false,
          focus,
          notice: null,
          certificates: [],
          certificateIndex: 0,
          origins: { value: '', cursor: 0 },
        },
      });
    expect(press(assign('certificate'), named('right'))).toEqual({
      kind: 'cycle-option',
      delta: 1,
    });
    expect(press(assign('certificate'), char('c'))).toBeNull();
    expect(press(assign('certificate'), named('tab'))).toEqual({
      kind: 'switch-field',
    });
    expect(press(assign('origins'), char('c'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'c' },
    });
    expect(press(assign('origins'), named('return'))).toEqual({
      kind: 'submit',
    });
    expect(press(assign('origins'), named('escape'))).toEqual({
      kind: 'cancel',
    });
  });

  describe('MCP screen', () => {
    const mcp = (
      mode: 'browse' | 'confirm-forget' | 'confirm-edit' | 'connect',
    ): AppState =>
      on({
        kind: 'mcp',
        view: mcpView(),
        selected: 0,
        mode,
        error: null,
        isLoading: false,
      });

    it('maps the grant, revoke, forget and connect keys while browsing', () => {
      const cases: [KeyInput, Intent][] = [
        [char('r'), { kind: 'toggle-grant', permission: 'read' }],
        [char('p'), { kind: 'toggle-grant', permission: 'replay' }],
        [char('e'), { kind: 'toggle-grant', permission: 'edit' }],
        [char('x'), { kind: 'revoke-client' }],
        [char('f'), { kind: 'begin-forget' }],
        [char('c'), { kind: 'show-connect' }],
        [char('h'), { kind: 'show-changes' }],
        [named('down'), { kind: 'move-selection', delta: 1 }],
        [named('escape'), { kind: 'open', target: 'main-menu' }],
      ];
      for (const [key, intent] of cases) {
        expect(keymap(mcp('browse'), key)).toEqual(intent);
      }
    });

    it('asks yes or no before forgetting and only leaves the instructions', () => {
      expect(keymap(mcp('confirm-forget'), char('y'))).toEqual({
        kind: 'answer-confirm',
        isYes: true,
      });
      expect(keymap(mcp('confirm-forget'), char('r'))).toBeNull();
      expect(keymap(mcp('confirm-edit'), char('n'))).toEqual({
        kind: 'answer-confirm',
        isYes: false,
      });
      expect(keymap(mcp('confirm-edit'), char('e'))).toBeNull();
      expect(keymap(mcp('connect'), named('escape'))).toEqual({
        kind: 'cancel',
      });
      expect(keymap(mcp('connect'), char('x'))).toBeNull();
    });
  });

  describe('Changes screen', () => {
    const changes = (mode: 'list' | 'detail' | 'confirm-restore'): AppState =>
      on({
        kind: 'changes',
        entries: [],
        selected: 0,
        mode,
        error: null,
        notice: null,
        isLoading: false,
      });

    it('lists with move, open, restore and back', () => {
      const cases: [KeyInput, Intent][] = [
        [named('down'), { kind: 'move-selection', delta: 1 }],
        [named('return'), { kind: 'submit' }],
        [char('r'), { kind: 'begin-restore' }],
        [named('escape'), { kind: 'cancel' }],
        [char('q'), { kind: 'quit' }],
      ];
      for (const [key, intent] of cases) {
        expect(keymap(changes('list'), key)).toEqual(intent);
      }
    });

    it('shows a detail that only restores or goes back', () => {
      expect(keymap(changes('detail'), char('r'))).toEqual({
        kind: 'begin-restore',
      });
      expect(keymap(changes('detail'), named('escape'))).toEqual({
        kind: 'cancel',
      });
      expect(keymap(changes('detail'), named('down'))).toBeNull();
    });

    it('asks yes or no before restoring', () => {
      expect(keymap(changes('confirm-restore'), char('y'))).toEqual({
        kind: 'answer-confirm',
        isYes: true,
      });
      expect(keymap(changes('confirm-restore'), char('r'))).toBeNull();
    });
  });
});
