import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { renderEditorScreen } from '../../../src/tui/render/screens/editor-screen.ts';
import { plainContext } from '../../support/render-context.ts';
import { clickAt, editableWith } from '../../support/tui-fixtures.ts';

function dialog(type: 'confirm' | 'prompt'): RecordingEvent {
  return {
    kind: 'dialog',
    offsetMs: 500,
    pageId: 'page1',
    dialogType: type,
    message: type === 'prompt' ? 'Name\u001b[2J?' : 'Delete it?',
    defaultValue: type === 'prompt' ? 'Ana' : '',
    ordinal: 1,
    action: null,
    promptText: null,
  };
}

function editor(
  steps: readonly RecordingEvent[],
  ...changes: AppAction[]
): AppState {
  return [
    { type: 'editor-opened', opened: editableWith(steps) } as const,
    ...changes,
  ].reduce<AppState>(appReducer, initialState());
}

const ask = (index: number): AppAction => ({
  type: 'editor',
  change: { kind: 'ask-dialog', index },
});

function render(state: AppState) {
  if (state.screen.kind !== 'editor') throw new Error('not the editor');
  return renderEditorScreen(state.screen, plainContext());
}

describe('src/tui/render/screens/editor-dialog-lines.ts', () => {
  it('names a confirm that has no answer and offers accept and dismiss', () => {
    const view = render(editor([dialog('confirm')], ask(0)));
    expect(view.body.join('\n')).toContain(
      'dialog "Delete it?" has no recorded answer',
    );
    expect(view.hints.map((hint) => hint.key)).toEqual(['a', 'd', 'esc']);
  });

  it('shows a prompt with its sanitized text and the typed answer field', () => {
    const typed = appReducer(editor([dialog('prompt')], ask(0)), {
      type: 'edit-text',
      edit: { kind: 'insert', text: '!' },
    });
    const view = render(typed);
    const text = view.body.join('\n');
    expect(text).toContain('Name·[2J?');
    expect(text).not.toContain('\u001b');
    expect(text).toContain('Answer: Ana!');
    expect(view.hints.map((hint) => hint.key)).toEqual([
      'enter',
      'ctrl+d',
      'esc',
    ]);
  });
});

describe('src/tui/domain/reduce-editor-dialog.ts', () => {
  it('asks only about a dialog step', () => {
    const state = editor([clickAt(0, 'Open')], ask(0));
    expect(state.screen).toMatchObject({ mode: { kind: 'browse' } });
  });

  it('ignores an answer when none is being asked', () => {
    const state = editor([dialog('confirm')], {
      type: 'editor',
      change: { kind: 'answer-dialog', action: 'accept' },
    });
    expect(state.screen).toMatchObject({
      mode: { kind: 'browse' },
      history: [],
    });
  });

  it('does not take typed text for a confirm', () => {
    const state = appReducer(editor([dialog('confirm')], ask(0)), {
      type: 'edit-text',
      edit: { kind: 'insert', text: 'x' },
    });
    expect(state.screen).toMatchObject({
      mode: { kind: 'dialog-answer', input: { value: '' } },
    });
  });

  it('drops an answer for a step that stopped being a dialog', () => {
    const asked = editor([dialog('confirm')], ask(0));
    if (asked.screen.kind !== 'editor') throw new Error('not the editor');
    const moved: AppState = {
      ...asked,
      screen: {
        ...asked.screen,
        draft: { ...asked.screen.draft, events: [clickAt(0, 'Open')] },
      },
    };
    const state = appReducer(moved, {
      type: 'editor',
      change: { kind: 'answer-dialog', action: 'accept' },
    });
    expect(state.screen).toMatchObject({ history: [] });
  });
});
