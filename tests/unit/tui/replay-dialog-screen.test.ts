import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { ReplayScreen } from '../../../src/tui/domain/app-state.ts';
import type { IdentifiedDialog } from '../../../src/shared/domain/recording-event.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { renderReplayScreen } from '../../../src/tui/render/screens/replay-screen.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import { plainContext } from '../../support/render-context.ts';

function screen(
  dialog: IdentifiedDialog | null,
  promptText = emptyField(''),
): ReplayScreen {
  return {
    kind: 'replay',
    browser: BRAVE_CHOICE,
    warnings: [],
    name: 'Checkout',
    events: [],
    timing: RECORDED_TIMING,
    startedAtMs: 0,
    promptText,
    view: {
      status: 'running',
      steps: [],
      errorMessage: null,
      warnings: [],
      runDirectory: null,
      pendingDialog: dialog,
    },
  };
}

const CONFIRM: IdentifiedDialog = {
  id: 1,
  dialogType: 'confirm',
  message: 'Delete\u001b[2J it?',
  defaultValue: '',
};
const PROMPT: IdentifiedDialog = {
  id: 2,
  dialogType: 'prompt',
  message: 'Name?',
  defaultValue: 'Ana',
};

describe('src/tui/render/screens/replay-screen.ts (dialog)', () => {
  it('shows the sanitized dialog text and the accept, dismiss and cancel keys', () => {
    const view = renderReplayScreen(screen(CONFIRM), plainContext());
    const text = view.body.join('\n');
    expect(text).toContain('! confirm dialog: "Delete·[2J it?"');
    expect(text).not.toContain('\u001b');
    expect(view.hints).toEqual([
      { key: 'a', label: 'accept' },
      { key: 'd', label: 'dismiss' },
      { key: 'c', label: 'cancel' },
    ]);
  });

  it('shows the answer field of a prompt and its keys', () => {
    const view = renderReplayScreen(
      screen(PROMPT, emptyField('Ana')),
      plainContext(),
    );
    const text = view.body.join('\n');
    expect(text).toContain('! prompt dialog: "Name?"');
    expect(text).toContain('Answer: Ana');
    expect(view.hints).toEqual([
      { key: 'enter', label: 'accept' },
      { key: 'esc', label: 'dismiss' },
    ]);
  });

  it('shows nothing extra without a waiting dialog', () => {
    const view = renderReplayScreen(screen(null), plainContext());
    expect(view.body.join('\n')).not.toContain('dialog');
    expect(view.hints).toEqual([{ key: 'c', label: 'cancel' }]);
  });
});
