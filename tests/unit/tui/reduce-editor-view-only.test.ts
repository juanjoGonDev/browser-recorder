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

const NOTICE = 'Repeat and pick-first steps can be viewed but not edited yet.';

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

const EDITS: readonly AppAction[] = [
  { type: 'editor', change: { kind: 'delete-step' } },
  { type: 'editor', change: { kind: 'toggle-move' } },
  { type: 'editor', change: { kind: 'begin-edit', target: 'pause' } },
  { type: 'editor', change: { kind: 'branch-step', action: 'wrap' } },
  { type: 'editor', change: { kind: 'edit-condition', action: 'add' } },
];

describe('src/tui/domain/reduce-editor.ts view-only recordings', () => {
  it.each([
    ['a repeat', [clickAt(0), repeatUntil(100, [clickAt(200)])]],
    ['a pick-first', [clickAt(0), pickFirst(100)]],
    [
      'an if on a some predicate',
      [
        {
          ...visibleIf(100, [clickAt(200)]),
          condition: slotCondition(),
        } as RecordingEvent,
      ],
    ],
  ])('opens %s with the view-only notice', (_name, events) => {
    expect(editor(opened(events)).notice).toBe(NOTICE);
  });

  it('refuses every edit and keeps the draft exactly as opened', () => {
    const start = opened([clickAt(0), repeatUntil(100, [clickAt(200)])]);
    for (const edit of EDITS) {
      const after = editor(apply(start, edit));
      expect(after.draft).toBe(editor(start).draft);
      expect(after.history).toHaveLength(0);
      expect(after.mode.kind).toBe('browse');
      expect(after.notice).toBe(NOTICE);
      expect(isDirty(after)).toBe(false);
    }
  });

  it('still lets the cursor walk over the steps and the screen be left', () => {
    const start = opened([clickAt(0), repeatUntil(100, [clickAt(200)])]);
    const moved = apply(start, { type: 'move-selection', delta: 2 });
    expect(editor(moved).cursor.selected).toBe(2);
    const asked = apply(start, {
      type: 'editor',
      change: { kind: 'request-discard' },
    });
    expect(editor(asked).mode.kind).toBe('confirm-discard');
  });

  it('keeps a recording without those steps fully editable', () => {
    const start = opened([clickAt(0), clickAt(100)]);
    expect(editor(start).notice).toBeNull();
    const deleted = apply(start, {
      type: 'editor',
      change: { kind: 'delete-step' },
    });
    expect(editor(deleted).draft.events).toHaveLength(1);
  });
});
