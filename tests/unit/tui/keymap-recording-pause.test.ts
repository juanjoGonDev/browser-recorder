import { describe, expect, it } from 'vitest';

import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import type {
  AppState,
  RecordingScreen,
} from '../../../src/tui/domain/app-state.ts';
import type { Intent } from '../../../src/tui/domain/intent.ts';
import type { KeyInput } from '../../../src/tui/domain/key-input.ts';
import { keymap } from '../../../src/tui/domain/keymap.ts';
import { clicks, recordingScreen } from '../../support/tui-fixtures.ts';

function char(text: string): KeyInput {
  return { name: null, sequence: text, ctrl: false, meta: false, shift: false };
}

function named(name: string): KeyInput {
  return { name, sequence: name, ctrl: false, meta: false, shift: false };
}

function control(name: string): KeyInput {
  return {
    name,
    sequence: name,
    ctrl: true,
    meta: false,
    shift: false,
  };
}

function press(screen: RecordingScreen, key: KeyInput): Intent | null {
  const state: AppState = { ...initialState(), screen };
  return keymap(state, key);
}

const PAUSED = recordingScreen({ pausedAtMs: 1000 });
const FAILED = recordingScreen({ restartError: 'launch failed' });
const ANSWER_YES: Intent = { kind: 'answer-confirm', isYes: true };
const ANSWER_NO: Intent = { kind: 'answer-confirm', isYes: false };

describe('src/tui/domain/keymap.ts recording pause and restart keys', () => {
  it('pauses with p while recording and does not map r', () => {
    expect(press(recordingScreen(), char('p'))).toEqual({
      kind: 'toggle-pause',
    });
    expect(press(recordingScreen(), char('r'))).toBeNull();
    expect(press(recordingScreen(), char('s'))).toEqual({
      kind: 'stop-recording',
    });
    expect(press(recordingScreen(), char('x'))).toEqual({
      kind: 'request-discard',
    });
  });

  it('continues with p, starts over with r, and still stops or discards while paused', () => {
    expect(press(PAUSED, char('p'))).toEqual({ kind: 'toggle-pause' });
    expect(press(PAUSED, char('r'))).toEqual({ kind: 'request-restart' });
    expect(press(PAUSED, char('s'))).toEqual({ kind: 'stop-recording' });
    expect(press(PAUSED, char('x'))).toEqual({ kind: 'request-discard' });
  });

  it('resumes with p around a pending non-prompt dialog', () => {
    const dialog = recordingScreen({
      pausedAtMs: 1,
      pendingDialog: {
        dialogType: 'confirm',
        message: 'Continue?',
        defaultValue: '',
      },
    });

    expect(press(dialog, char('p'))).toEqual({ kind: 'toggle-pause' });
    expect(press(dialog, char('a'))).toEqual({
      kind: 'respond-dialog',
      action: 'accept',
    });
    expect(press(dialog, char('d'))).toEqual({
      kind: 'respond-dialog',
      action: 'dismiss',
    });
    expect(press(dialog, char('r'))).toEqual({ kind: 'request-restart' });
    expect(press(dialog, char('s'))).toBeNull();
    expect(press(dialog, char('x'))).toBeNull();
  });

  it('resumes with Ctrl+P without consuming prompt text', () => {
    const prompt = recordingScreen({
      pausedAtMs: 1,
      pendingDialog: {
        dialogType: 'prompt',
        message: 'Name?',
        defaultValue: '',
      },
    });

    expect(press(prompt, control('p'))).toEqual({ kind: 'toggle-pause' });
    expect(press(prompt, control('r'))).toEqual({ kind: 'request-restart' });
    expect(press(prompt, char('p'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'p' },
    });
    expect(press(prompt, char('r'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'r' },
    });
  });

  it('keeps pause available while a dialog is pending during recording', () => {
    const confirm = recordingScreen({
      pendingDialog: {
        dialogType: 'confirm',
        message: 'Continue?',
        defaultValue: '',
      },
    });
    const prompt = recordingScreen({
      pendingDialog: {
        dialogType: 'prompt',
        message: 'Name?',
        defaultValue: '',
      },
    });

    expect(press(confirm, char('p'))).toEqual({ kind: 'toggle-pause' });
    expect(press(prompt, control('p'))).toEqual({ kind: 'toggle-pause' });
    expect(press(prompt, char('p'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'p' },
    });
  });

  it('answers y, n, Return and Escape and ignores other keys while confirming a restart', () => {
    const asking = recordingScreen({
      pausedAtMs: 1,
      isConfirmingRestart: true,
    });
    expect(press(asking, char('y'))).toEqual(ANSWER_YES);
    expect(press(asking, char('n'))).toEqual(ANSWER_NO);
    expect(press(asking, named('escape'))).toEqual(ANSWER_NO);
    expect(press(asking, named('return'))).toEqual(ANSWER_NO);
    expect(press(asking, char('s'))).toBeNull();
    expect(press(asking, char('r'))).toBeNull();
  });

  it('keeps the discard confirm to y and n while paused', () => {
    const asking = recordingScreen({
      pausedAtMs: 1,
      isConfirmingDiscard: true,
    });
    expect(press(asking, char('y'))).toEqual(ANSWER_YES);
    expect(press(asking, char('p'))).toBeNull();
  });

  it('offers only r and x after a failed restart', () => {
    expect(press(FAILED, char('r'))).toEqual({ kind: 'request-restart' });
    expect(press(FAILED, char('x'))).toEqual({ kind: 'request-discard' });
    expect(press(FAILED, char('s'))).toBeNull();
    expect(press(FAILED, char('p'))).toBeNull();
  });

  it('also offers s while the failed restart kept a capture to save', () => {
    const retained = recordingScreen({
      restartError: 'close failed',
      events: clicks(2),
    });
    expect(press(retained, char('s'))).toEqual({ kind: 'stop-recording' });
    expect(press(retained, char('x'))).toEqual({ kind: 'request-discard' });
    expect(press(retained, char('p'))).toBeNull();
  });

  it('maps nothing while restarting or stopping', () => {
    const restarting = recordingScreen({ isRestarting: true });
    for (const letter of ['p', 'r', 's', 'x', 'y']) {
      expect(press(restarting, char(letter))).toBeNull();
      expect(
        press(recordingScreen({ isStopping: true }), char(letter)),
      ).toBeNull();
    }
  });
});
