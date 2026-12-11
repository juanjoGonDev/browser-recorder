import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type {
  AppState,
  EditorScreen,
} from '../../../src/tui/domain/app-state.ts';
import { isDirty } from '../../../src/tui/domain/reduce-editor.ts';
import {
  clickAt,
  editableWith,
  visibleIf,
} from '../../support/tui-fixtures.ts';
import {
  pickFirst,
  repeatUntil,
  slotCondition,
} from '../../support/workflow-steps.ts';

function opened(events: readonly RecordingEvent[]): AppState {
  return appReducer(initialState(), {
    type: 'editor-opened',
    opened: editableWith(events),
  });
}

function editor(state: AppState): EditorScreen {
  if (state.screen.kind !== 'editor') throw new Error('not the editor');
  return state.screen;
}

function apply(state: AppState, ...changes: AppAction[]): AppState {
  return changes.reduce(appReducer, state);
}

const SOME_IF = {
  ...visibleIf(100, [clickAt(200)]),
  condition: slotCondition(),
} as RecordingEvent;

describe('src/tui/domain/reduce-editor.ts recordings with workflow steps', () => {
  it.each([
    ['a repeat', [clickAt(0), repeatUntil(100, [clickAt(200)])]],
    ['a pick-first', [clickAt(0), pickFirst(100)]],
    ['an if on a some predicate', [SOME_IF]],
  ])('opens %s without a notice and clean', (_name, events) => {
    const screen = editor(opened(events));
    expect(screen.notice).toBeNull();
    expect(isDirty(screen)).toBe(false);
  });

  it('edits a recording that holds a pick-first like any other', () => {
    const start = opened([clickAt(0), pickFirst(100)]);
    const deleted = apply(start, {
      type: 'editor',
      change: { kind: 'delete-step' },
    });
    expect(editor(deleted).draft.events).toHaveLength(1);
    expect(editor(deleted).error).toBeNull();
    expect(isDirty(editor(deleted))).toBe(true);
  });
});
