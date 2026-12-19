import { describe, expect, it } from 'vitest';

import type {
  PageId,
  RecordingEvent,
} from '../../../src/shared/domain/recording-event.ts';
import type {
  AppAction,
  EditorChange,
} from '../../../src/tui/domain/app-action.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type {
  AppState,
  EditorScreen,
} from '../../../src/tui/domain/app-state.ts';
import type { EditableRecording } from '../../../src/tui/domain/app-views.ts';
import type { ConditionForm } from '../../../src/tui/domain/condition-form.ts';
import { editedDraft } from '../../../src/tui/domain/editor-edits.ts';
import type { ConditionAction } from '../../../src/tui/domain/intent.ts';
import { isDirty } from '../../../src/tui/domain/reduce-editor.ts';
import {
  clickAt,
  editableWith,
  passwordFill,
  visibleIf,
} from '../../support/tui-fixtures.ts';

const GOTO: RecordingEvent = {
  kind: 'goto',
  offsetMs: 500,
  pageId: 'page1',
  url: 'https://shop.test/',
};

function run(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state);
}

function opened(events: readonly RecordingEvent[]): AppState {
  return run(initialState(), {
    type: 'editor-opened',
    opened: editableWith(events),
  });
}

function change(state: AppState, ...changes: EditorChange[]): AppState {
  return run(
    state,
    ...changes.map((item): AppAction => ({ type: 'editor', change: item })),
  );
}

function select(state: AppState, index: number): AppState {
  return run(state, { type: 'move-selection', delta: index });
}

function type(state: AppState, text: string): AppState {
  return run(
    state,
    { type: 'edit-text', edit: { kind: 'clear-line' } },
    { type: 'edit-text', edit: { kind: 'insert', text } },
  );
}

function editor(state: AppState): EditorScreen {
  if (state.screen.kind !== 'editor') throw new Error('not the editor');
  return state.screen;
}

function names(state: AppState): string[] {
  return editor(state).draft.events.map((event) =>
    event.kind === 'click' ? event.target.description : event.kind,
  );
}

/** Clicks A, B, C one second apart. */
function threeClicks(): AppState {
  return opened([clickAt(0, 'A'), clickAt(1000, 'B'), clickAt(2000, 'C')]);
}

function tabOpened(pageId: PageId): RecordingEvent {
  return {
    kind: 'page-opened',
    offsetMs: 0,
    pageId,
    openerPageId: 'page1',
    cause: 'action',
    url: 'https://shop.test/',
  };
}

describe('src/tui/domain/reduce-editor.ts', () => {
  it('opens on a clean draft of the recording at the first step', () => {
    const screen = editor(threeClicks());
    expect(screen.mode).toEqual({ kind: 'browse' });
    expect(screen.cursor.selected).toBe(0);
    expect(screen.draft.events).toBe(screen.opened.recording.events);
    expect(isDirty(screen)).toBe(false);
  });

  it('deletes the selected step and undoes it back to a clean draft', () => {
    const deleted = change(select(threeClicks(), 1), { kind: 'delete-step' });
    expect(names(deleted)).toEqual(['A', 'C']);
    expect(isDirty(editor(deleted))).toBe(true);
    const undone = change(deleted, { kind: 'undo' });
    expect(names(undone)).toEqual(['A', 'B', 'C']);
    expect(isDirty(editor(undone))).toBe(false);
  });

  it('keeps the selection on the last step after deleting it', () => {
    const deleted = change(select(threeClicks(), 2), { kind: 'delete-step' });
    expect(editor(deleted).cursor.selected).toBe(1);
  });

  it('says there is nothing to undo on a fresh draft', () => {
    expect(editor(change(threeClicks(), { kind: 'undo' })).notice).toBe(
      'Nothing to undo.',
    );
  });

  it('moves a grabbed step as one change for undo', () => {
    const moved = change(
      select(threeClicks(), 2),
      { kind: 'toggle-move' },
      { kind: 'move-step', delta: -1 },
      { kind: 'move-step', delta: -1 },
      { kind: 'toggle-move' },
    );
    expect(names(moved)).toEqual(['C', 'A', 'B']);
    expect(editor(moved).cursor.selected).toBe(0);
    expect(editor(moved).mode).toEqual({ kind: 'browse' });
    expect(names(change(moved, { kind: 'undo' }))).toEqual(['A', 'B', 'C']);
  });

  it('pushes nothing when a grabbed step is dropped where it was', () => {
    const dropped = change(
      threeClicks(),
      { kind: 'toggle-move' },
      { kind: 'move-step', delta: -1 },
      { kind: 'toggle-move' },
    );
    expect(editor(dropped).history).toEqual([]);
  });

  it('refuses a move that runs a step on a tab before it opens', () => {
    const state = select(
      opened([
        clickAt(0),
        tabOpened('page2'),
        { ...clickAt(900), pageId: 'page2' },
      ]),
      2,
    );
    const refused = change(
      state,
      { kind: 'toggle-move' },
      { kind: 'move-step', delta: -1 },
    );
    expect(editor(refused).draft).toBe(editor(state).draft);
    expect(editor(refused).error).toBe(
      'Step 2 would run on tab 2 before the step that opens it.',
    );
    expect(editor(refused).cursor.selected).toBe(2);
  });

  it('refuses deleting the step that opens a tab later steps use', () => {
    const state = select(
      opened([
        clickAt(0, 'Open'),
        tabOpened('page2'),
        { ...clickAt(900), pageId: 'page2' },
      ]),
      1,
    );
    const refused = change(state, { kind: 'delete-step' });
    expect(names(refused)).toEqual(['Open', 'page-opened', 'Button']);
    expect(editor(refused).error).toBe(
      'Step 2 would run on tab 2, which no step opens.',
    );
  });

  it('refuses to separate a popup from the click that opens it', () => {
    const popup = opened([
      GOTO,
      clickAt(1000, 'Open chat'),
      tabOpened('page2'),
      { kind: 'reload', offsetMs: 2000, pageId: 'page2' },
    ]);
    const moved = change(
      select(popup, 2),
      { kind: 'toggle-move' },
      { kind: 'move-step', delta: -1 },
    );
    expect(names(moved)).toEqual([
      'goto',
      'Open chat',
      'page-opened',
      'reload',
    ]);
    expect(editor(moved).error).toBe(
      'Step 2 would wait for tab 2 to open with no earlier action to open it.',
    );
    const deleted = change(select(popup, 1), { kind: 'delete-step' });
    expect(names(deleted)).toEqual([
      'goto',
      'Open chat',
      'page-opened',
      'reload',
    ]);
    expect(editor(deleted).error).toBe(
      'Step 2 would wait for tab 2 to open with no earlier action to open it.',
    );
  });

  it('does not block a draft whose tabs were already out of order', () => {
    const state = opened([
      { ...clickAt(0), pageId: 'page2' },
      clickAt(500, 'B'),
    ]);
    expect(names(change(state, { kind: 'delete-step' }))).toEqual(['B']);
  });

  it('edits a URL and refuses one that is not http or https', () => {
    const editing = change(opened([GOTO]), {
      kind: 'begin-edit',
      target: 'value',
    });
    expect(editor(editing).mode).toMatchObject({
      kind: 'edit',
      field: 'url',
      input: { value: GOTO.url },
    });
    const refused = change(type(editing, 'ftp://shop.test/'), {
      kind: 'apply-edit',
    });
    expect(editor(refused).error).toBe('Type an http or https URL.');
    expect(editor(refused).mode.kind).toBe('edit');
    expect(editor(refused).draft.events[0]).toBe(GOTO);
    const applied = change(type(refused, 'https://shop.test/cart'), {
      kind: 'apply-edit',
    });
    expect(editor(applied).draft.events[0]).toEqual({
      ...GOTO,
      url: 'https://shop.test/cart',
    });
    expect(editor(applied).mode).toEqual({ kind: 'browse' });
    expect(editor(applied).error).toBeNull();
  });

  it('starts a password edit empty and refuses an empty password', () => {
    const editing = change(opened([passwordFill(0, 'hunter2')]), {
      kind: 'begin-edit',
      target: 'value',
    });
    expect(editor(editing).mode).toMatchObject({
      kind: 'edit',
      field: 'text',
      input: { value: '' },
    });
    const refused = change(editing, { kind: 'apply-edit' });
    expect(editor(refused).error).toBe(
      'Type the new password, or press esc to keep the current one.',
    );
    const applied = change(type(refused, 'n3w'), { kind: 'apply-edit' });
    expect(editor(applied).draft.events[0]).toEqual(passwordFill(0, 'n3w'));
  });

  it('prefills the text of a plain fill', () => {
    const fill = { ...passwordFill(0, 'ana@shop.test'), isSensitive: false };
    const editing = change(opened([fill]), {
      kind: 'begin-edit',
      target: 'value',
    });
    expect(editor(editing).mode).toMatchObject({
      field: 'text',
      input: { value: 'ana@shop.test' },
    });
  });

  it('edits the pause in seconds and shifts the later steps', () => {
    const editing = change(select(threeClicks(), 1), {
      kind: 'begin-edit',
      target: 'pause',
    });
    expect(editor(editing).mode).toMatchObject({
      field: 'pause',
      input: { value: '1' },
    });
    const applied = change(type(editing, '2,5'), { kind: 'apply-edit' });
    expect(editor(applied).draft.events.map((event) => event.offsetMs)).toEqual(
      [0, 2500, 3500],
    );
    expect(editor(applied).draft.durationMs).toBe(61_500);
  });

  it('closes an edit that changes nothing without an undo step', () => {
    const editing = change(opened([GOTO]), {
      kind: 'begin-edit',
      target: 'value',
    });
    const applied = change(editing, { kind: 'apply-edit' });
    expect(editor(applied).mode).toEqual({ kind: 'browse' });
    expect(editor(applied).history).toEqual([]);
  });

  it('explains that a value from an input or a template is not edited here', () => {
    const bound = opened([
      { ...GOTO, url: { kind: 'template', text: 'https://shop.test/{q}' } },
      {
        ...passwordFill(900, ''),
        value: { kind: 'input', name: 'pin' },
      } as RecordingEvent,
    ]);
    const onGoto = change(bound, { kind: 'begin-edit', target: 'value' });
    expect(editor(onGoto).mode).toEqual({ kind: 'browse' });
    expect(editor(onGoto).error).toBe(
      'This URL comes from a template; press p to change its pause.',
    );
    const onFill = change(select(bound, 1), {
      kind: 'begin-edit',
      target: 'value',
    });
    expect(editor(onFill).error).toBe(
      'This text comes from an input; press p to change its pause.',
    );
  });

  it('explains that a click only has a pause to edit', () => {
    const state = change(threeClicks(), {
      kind: 'begin-edit',
      target: 'value',
    });
    expect(editor(state).mode).toEqual({ kind: 'browse' });
    expect(editor(state).error).toBe(
      'A click has no text or URL to edit; press p to change its pause.',
    );
  });

  it('keeps the last 100 changes for undo', () => {
    const many = Array.from({ length: 120 }, (_, index) =>
      clickAt(index * 10, String(index)),
    );
    const deletes = Array.from({ length: 110 }, (): EditorChange => ({
      kind: 'delete-step',
    }));
    const state = change(opened(many), ...deletes);
    expect(editor(state).history).toHaveLength(100);
    expect(editor(state).draft.events).toEqual(many.slice(110));
    const undos = Array.from({ length: 100 }, (): EditorChange => ({
      kind: 'undo',
    }));
    const undone = change(state, ...undos);
    // The oldest 10 deletes fell out; the newest 100 come back.
    expect(editor(undone).draft.events).toEqual(many.slice(10));
    const beyond = change(undone, { kind: 'undo' });
    expect(editor(beyond).draft.events).toEqual(many.slice(10));
    expect(editor(beyond).notice).toBe('Nothing to undo.');
  });

  it('asks before discarding and goes back to browsing on no', () => {
    const asking = change(threeClicks(), { kind: 'request-discard' });
    expect(editor(asking).mode).toEqual({ kind: 'confirm-discard' });
    expect(editor(change(asking, { kind: 'close-mode' })).mode).toEqual({
      kind: 'browse',
    });
  });

  it('takes the saved recording as the clean base', () => {
    const deleted = change(threeClicks(), { kind: 'delete-step' });
    const { opened } = editor(deleted);
    const saved: EditableRecording = {
      ...opened,
      revision: 'saved',
      recording: {
        ...opened.recording,
        events: editor(deleted).draft.events,
        updatedAt: '2026-10-05T13:00:00.000Z',
      },
    };
    const after = change(deleted, { kind: 'saved', opened: saved });
    expect(editor(after).opened).toBe(saved);
    expect(isDirty(editor(after))).toBe(false);
    expect(editor(after).notice).toBe('Saved.');
    expect(isDirty(editor(change(after, { kind: 'undo' })))).toBe(true);
  });

  it('shows a failure and a notice without touching the draft', () => {
    const deleted = change(threeClicks(), { kind: 'delete-step' });
    const failed = change(deleted, { kind: 'failed', message: 'Disk full.' });
    expect(editor(failed).error).toBe('Disk full.');
    expect(editor(failed).draft).toBe(editor(deleted).draft);
    const noticed = change(threeClicks(), {
      kind: 'notice',
      message: 'No changes to save.',
    });
    expect(editor(noticed).notice).toBe('No changes to save.');
  });

  it('moves the selection only while browsing', () => {
    const moving = change(threeClicks(), { kind: 'toggle-move' });
    expect(editor(select(moving, 1)).cursor.selected).toBe(0);
    expect(editor(select(threeClicks(), 1)).cursor.selected).toBe(1);
  });

  it('ignores editor changes on any other screen', () => {
    const state = initialState();
    expect(change(state, { kind: 'delete-step' })).toBe(state);
  });

  describe('follow-ups', () => {
    function alert(): RecordingEvent {
      return {
        kind: 'dialog',
        offsetMs: 1100,
        pageId: 'page1',
        dialogType: 'alert',
        message: 'Sure?',
        defaultValue: '',
        ordinal: 1,
        action: 'accept',
        promptText: null,
      };
    }

    function grabbed(state: AppState, delta: -1 | 1): AppState {
      return change(
        state,
        { kind: 'toggle-move' },
        { kind: 'move-step', delta },
      );
    }

    it('refuses a move that hands a dialog to another step', () => {
      const state = select(
        opened([clickAt(0, 'A'), alert(), clickAt(2000, 'B')]),
        2,
      );
      const refused = grabbed(state, -1);
      expect(editor(refused).draft).toBe(editor(state).draft);
      expect(editor(refused).error).toBe(
        'Step 3 would no longer follow the step that causes it.',
      );
    });

    it('refuses to move the trigger away from its dialog', () => {
      const state = opened([clickAt(0, 'A'), alert(), clickAt(2000, 'B')]);
      const refused = grabbed(state, 1);
      expect(editor(refused).draft).toBe(editor(state).draft);
      expect(editor(refused).error).toBe(
        'Step 1 would no longer follow the step that causes it.',
      );
    });

    it('moves a step that no follow-up depends on', () => {
      const state = opened([
        clickAt(0, 'B'),
        clickAt(500, 'C'),
        clickAt(900, 'A'),
        alert(),
      ]);
      expect(names(grabbed(state, 1))).toEqual(['C', 'B', 'A', 'dialog']);
    });

    it('refuses to send a dialog to the other branch of its if', () => {
      const state = select(
        opened([
          clickAt(0, 'A'),
          visibleIf(1000, [clickAt(1500, 'B'), alert()]),
        ]),
        3,
      );
      const refused = change(state, { kind: 'branch-step', action: 'other' });
      expect(editor(refused).draft).toBe(editor(state).draft);
      expect(editor(refused).error).toBe(
        'Step 4 would no longer follow the step that causes it.',
      );
    });

    it('sends a step nothing follows to the other branch', () => {
      const state = select(
        opened([clickAt(0, 'A'), visibleIf(1000, [clickAt(1500, 'B')])]),
        2,
      );
      const sent = change(state, { kind: 'branch-step', action: 'other' });
      expect(editor(sent).error).toBeNull();
    });
  });

  describe('conditions', () => {
    /** A, then an if around B and C, then D. */
    function branchy(): AppState {
      return opened([
        clickAt(0, 'A'),
        visibleIf(1000, [clickAt(1500, 'B'), clickAt(1800, 'C')]),
        clickAt(3000, 'D'),
      ]);
    }

    function nameOf(event: RecordingEvent): string {
      return event.kind === 'click' ? event.target.description : event.kind;
    }

    /** The draft as `A if(B C | D) E`: then and else split by a bar. */
    function shape(state: AppState): string {
      const of = (events: readonly RecordingEvent[]): string =>
        events
          .map((event) =>
            event.kind === 'if'
              ? `if(${of(event.then)} | ${of(event.else)})`
              : nameOf(event),
          )
          .join(' ');
      return of(editor(state).draft.events).replace(/ \)/gu, ')');
    }

    function onIf(state: AppState): Extract<RecordingEvent, { kind: 'if' }> {
      const step = editor(state).draft.events.find(
        (event) => event.kind === 'if',
      );
      if (step?.kind !== 'if') throw new Error('no if in the draft');
      return step;
    }

    it('wraps the selected step in an if that waits for its target, as one undo', () => {
      const wrapped = change(select(threeClicks(), 1), {
        kind: 'branch-step',
        action: 'wrap',
      });
      expect(shape(wrapped)).toBe('A if(B |) C');
      expect(editor(wrapped).cursor.selected).toBe(1);
      expect(onIf(wrapped).condition).toEqual({
        predicate: {
          kind: 'element',
          target: expect.objectContaining({ description: 'B' }) as unknown,
          state: 'visible',
        },
        windowMs: 5000,
      });
      const undone = change(wrapped, { kind: 'undo' });
      expect(shape(undone)).toBe('A B C');
      expect(isDirty(editor(undone))).toBe(false);
    });

    it('wraps a step without a target in an if on any page', () => {
      const wrapped = change(opened([GOTO]), {
        kind: 'branch-step',
        action: 'wrap',
      });
      expect(onIf(wrapped).condition.predicate).toEqual({
        kind: 'url',
        operator: 'contains',
        value: { kind: 'literal', text: '/' },
        isCaseSensitive: true,
      });
    });

    it('sends a branch step to the other branch and unwraps an if', () => {
      const other = change(select(branchy(), 2), {
        kind: 'branch-step',
        action: 'other',
      });
      expect(shape(other)).toBe('A if(C | B) D');
      const unwrapped = change(select(other, -2), {
        kind: 'branch-step',
        action: 'unwrap',
      });
      expect(shape(unwrapped)).toBe('A C B D');
      expect(editor(unwrapped).cursor.selected).toBe(1);
    });

    it('explains why a branch action does not apply to the step', () => {
      const unwrap = change(branchy(), {
        kind: 'branch-step',
        action: 'unwrap',
      });
      expect(editor(unwrap).error).toBe('Select an if to unwrap it.');
      const other = change(branchy(), { kind: 'branch-step', action: 'other' });
      expect(editor(other).error).toBe(
        'Select a step inside an if to send it to its other branch.',
      );
      expect(shape(other)).toBe('A if(B C |) D');
    });

    it('asks before deleting an if with steps inside and keeps it on no', () => {
      const asked = change(select(branchy(), 1), { kind: 'delete-step' });
      expect(editor(asked).mode).toEqual({ kind: 'confirm-delete', count: 2 });
      const kept = change(asked, { kind: 'confirm-delete', isYes: false });
      expect(editor(kept).mode).toEqual({ kind: 'browse' });
      expect(shape(kept)).toBe('A if(B C |) D');
      const deleted = change(asked, { kind: 'confirm-delete', isYes: true });
      expect(shape(deleted)).toBe('A D');
      expect(shape(change(deleted, { kind: 'undo' }))).toBe('A if(B C |) D');
    });

    it('deletes an empty if without asking', () => {
      const empty = opened([clickAt(0, 'A'), visibleIf(1000, [])]);
      const deleted = change(select(empty, 1), { kind: 'delete-step' });
      expect(shape(deleted)).toBe('A');
    });

    it('edits the condition in its form and applies it as one undo', () => {
      const form = change(select(branchy(), 1), {
        kind: 'begin-edit',
        target: 'value',
      });
      expect(editor(form).mode.kind).toBe('condition');
      const applied = change(type(form, '2'), { kind: 'apply-edit' });
      expect(editor(applied).mode).toEqual({ kind: 'browse' });
      expect(onIf(applied).condition.windowMs).toBe(2000);
      expect(onIf(change(applied, { kind: 'undo' })).condition.windowMs).toBe(
        5000,
      );
    });

    it('keeps the form open with the reason when the condition is invalid', () => {
      const form = change(select(branchy(), 1), {
        kind: 'begin-edit',
        target: 'value',
      });
      const refused = change(type(form, 'soon'), { kind: 'apply-edit' });
      expect(editor(refused).mode.kind).toBe('condition');
      expect(editor(refused).error).toBe(
        'Type the window in seconds, for example 5 (0 to 60).',
      );
      expect(onIf(refused).condition.windowMs).toBe(5000);
    });

    it('closes an unchanged condition without an undo step', () => {
      const applied = change(
        select(branchy(), 1),
        { kind: 'begin-edit', target: 'value' },
        { kind: 'apply-edit' },
      );
      expect(editor(applied).mode).toEqual({ kind: 'browse' });
      expect(editor(applied).history).toEqual([]);
    });

    it('moves a grabbed step into a branch and out again, selected all along', () => {
      const inside = change(
        branchy(),
        { kind: 'toggle-move' },
        { kind: 'move-step', delta: 1 },
      );
      expect(shape(inside)).toBe('if(A B C |) D');
      expect(editor(inside).cursor.selected).toBe(1);
      const back = change(inside, { kind: 'move-step', delta: -1 });
      expect(shape(back)).toBe('A if(B C |) D');
      expect(editor(back).cursor.selected).toBe(0);
      const dropped = change(back, { kind: 'toggle-move' });
      expect(editor(dropped).history).toHaveLength(1);
    });

    function formOf(state: AppState): ConditionForm {
      const { mode } = editor(state);
      if (mode.kind !== 'condition') throw new Error('no condition form');
      return mode.form;
    }

    /** The condition form of the `if` at step 1, one key per action. */
    function keys(...actions: ConditionAction[]): AppState {
      const form = change(select(branchy(), 1), {
        kind: 'begin-edit',
        target: 'value',
      });
      return change(
        form,
        ...actions.map((action): EditorChange => ({
          kind: 'edit-condition',
          action,
        })),
      );
    }

    it('refuses to open a condition that nests groups deeper than the form', () => {
      const nested: RecordingEvent = {
        kind: 'if',
        offsetMs: 1000,
        pageId: 'page1',
        then: [],
        else: [],
        condition: {
          predicate: {
            kind: 'all',
            predicates: [{ kind: 'any', predicates: [] }],
          },
          windowMs: 5000,
        },
      };
      const refused = change(select(opened([GOTO, nested]), 1), {
        kind: 'begin-edit',
        target: 'value',
      });
      expect(editor(refused).mode).toEqual({ kind: 'browse' });
      expect(editor(refused).error).toBe(
        'This condition nests groups deeper than the form edits or uses an input; change it in the file.',
      );
    });

    it('opens the pause of an if instead of its condition', () => {
      const pause = change(select(branchy(), 1), {
        kind: 'begin-edit',
        target: 'pause',
      });
      expect(editor(pause).mode).toMatchObject({
        kind: 'edit',
        field: 'pause',
      });
    });

    it('does not open a second field while one is open', () => {
      const form = keys();
      const again = change(form, { kind: 'begin-edit', target: 'pause' });
      expect(editor(again).mode).toBe(editor(form).mode);
    });

    it('walks the form rows both ways and wraps around', () => {
      expect(formOf(keys('next')).focus).toBe(1);
      expect(formOf(keys('previous')).focus).toBe(
        formOf(keys()).clauses.length * 4,
      );
      expect(formOf(keys('previous', 'next')).focus).toBe(0);
    });

    it('adds a clause, joins it with any and builds a group', () => {
      const added = keys('add');
      expect(formOf(added).clauses).toHaveLength(2);
      const joined = change(
        added,
        ...Array.from({ length: 5 }, (): EditorChange => ({
          kind: 'edit-condition',
          action: 'previous',
        })),
        { kind: 'edit-condition', action: 'cycle-forward' },
      );
      expect(formOf(joined).join).toBe('any');
      const applied = change(joined, { kind: 'apply-edit' });
      expect(onIf(applied).condition.predicate).toMatchObject({
        kind: 'any',
        predicates: [{ kind: 'element' }, { kind: 'element' }],
      });
    });

    it('stops adding clauses at the group limit', () => {
      const full = keys(...Array.from({ length: 12 }, () => 'add' as const));
      expect(formOf(full).clauses).toHaveLength(8);
    });

    it('removes the focused clause but never the last one', () => {
      expect(formOf(keys('add', 'remove')).clauses).toHaveLength(1);
      expect(formOf(keys('remove')).clauses).toHaveLength(1);
    });

    it('cycles a choice of the focused clause in both directions', () => {
      const forward = keys('next', 'cycle-forward');
      expect(formOf(forward).clauses[0]?.check).toBe('text');
      const back = keys('next', 'cycle-back');
      expect(formOf(back).clauses[0]?.check).toBe('input-is-true');
    });

    it('does not cycle a typed row and ignores typing on a choice row', () => {
      expect(formOf(keys('cycle-forward'))).toEqual(formOf(keys()));
      const typed = change(keys('next'), {
        kind: 'edit-condition',
        action: 'cycle-forward',
      });
      const text = run(typed, {
        type: 'edit-text',
        edit: { kind: 'insert', text: 'x' },
      });
      expect(formOf(text).clauses).toEqual(formOf(typed).clauses);
    });

    it('ignores a form key when no form is open', () => {
      const ignored = change(branchy(), {
        kind: 'edit-condition',
        action: 'next',
      });
      expect(editor(ignored).mode).toEqual({ kind: 'browse' });
    });

    it('has no draft to apply without an open field or on a step that is no if', () => {
      expect(editedDraft(editor(branchy()))).toBeNull();
      const form = editor(keys());
      const away = { ...form, cursor: { ...form.cursor, selected: 0 } };
      expect(editedDraft(away)).toBeNull();
    });

    it('selects any step of any branch', () => {
      expect(editor(select(branchy(), 9)).cursor.selected).toBe(4);
    });
  });
});
