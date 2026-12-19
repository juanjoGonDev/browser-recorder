import { describe, expect, it } from 'vitest';

import {
  flattenSteps,
  type RecordingEvent,
} from '../../../src/shared/domain/recording-event.ts';
import {
  deleteStep,
  moveStep,
  pauseBefore,
  sendToOtherBranch,
  setPause,
  stepAt,
  unwrapStep,
  type StepDraft,
  type TreeEdit,
} from '../../../src/tui/domain/edit-steps.ts';
import { clickAt } from '../../support/tui-fixtures.ts';
import { repeatUntil } from '../../support/workflow-steps.ts';

function draftOf(events: readonly RecordingEvent[]): StepDraft {
  return { events, durationMs: 20_000, inputs: [] };
}

function eventsOf(edit: TreeEdit | null): readonly RecordingEvent[] {
  return edit?.draft.events ?? [];
}

function names(events: readonly RecordingEvent[]): string[] {
  return flattenSteps(events).map((event) =>
    event.kind === 'click' ? event.target.description : event.kind,
  );
}

/** `A repeat(B C) D`: step numbers 0 to 4 in run order. */
const TREE = draftOf([
  clickAt(0, 'A'),
  repeatUntil(1000, [clickAt(1500, 'B'), clickAt(2000, 'C')]),
  clickAt(3000, 'D'),
]);

describe('src/tui/domain/edit-steps.ts repeat bodies', () => {
  it('numbers the steps of a body after the repeat, in run order', () => {
    expect(names(TREE.events)).toEqual(['A', 'repeat', 'B', 'C', 'D']);
    expect(stepAt(TREE.events, 3)).toMatchObject({ kind: 'click' });
    expect(pauseBefore(TREE.events, 2)).toBe(500);
    expect(pauseBefore(TREE.events, 4)).toBe(1000);
  });

  it('moves a step into the body from either side, one slot at a time', () => {
    const down = moveStep(TREE, 0, 1);
    expect(down?.selected).toBe(1);
    expect(names(eventsOf(down))).toEqual(['repeat', 'A', 'B', 'C', 'D']);
    const up = moveStep(TREE, 4, -1);
    expect(up?.selected).toBe(4);
    expect(names(eventsOf(up))).toEqual(['A', 'repeat', 'B', 'C', 'D']);
    const host = eventsOf(up).at(1);
    expect(host?.kind === 'repeat' ? host.body.length : 0).toBe(3);
  });

  it('leaves the body at either edge and keeps every offset', () => {
    const out = moveStep(TREE, 2, -1);
    expect(names(eventsOf(out))).toEqual(['A', 'B', 'repeat', 'C', 'D']);
    const after = moveStep(TREE, 3, 1);
    expect(names(eventsOf(after))).toEqual(['A', 'repeat', 'B', 'C', 'D']);
    expect(
      flattenSteps(eventsOf(after)).map((event) => event.offsetMs),
    ).toEqual([0, 1000, 1500, 2000, 3000]);
  });

  it('refuses to put a step that cannot repeat into a body', () => {
    const dialog: RecordingEvent = {
      kind: 'dialog',
      offsetMs: 0,
      pageId: 'page1',
      dialogType: 'alert',
      message: 'Hi',
      defaultValue: '',
      ordinal: 1,
      action: 'accept',
      promptText: null,
    };
    const draft = draftOf([dialog, TREE.events[1]]);
    expect(moveStep(draft, 0, 1)).toBeNull();
  });

  it('swaps inside a body like in any list', () => {
    const swapped = moveStep(TREE, 2, 1);
    expect(names(eventsOf(swapped))).toEqual(['A', 'repeat', 'C', 'B', 'D']);
  });

  it('has no other branch to send a body step to', () => {
    expect(sendToOtherBranch(TREE, 2)).toBeNull();
  });

  it('unwraps a repeat into its body and deletes a body step alone', () => {
    const open = unwrapStep(TREE, 1);
    expect(names(eventsOf(open))).toEqual(['A', 'B', 'C', 'D']);
    expect(unwrapStep(TREE, 0)).toBeNull();
    expect(names(deleteStep(TREE, 2).events)).toEqual([
      'A',
      'repeat',
      'C',
      'D',
    ]);
    expect(names(deleteStep(TREE, 1).events)).toEqual(['A', 'D']);
  });

  it('moves the steps after a repeat when a body pause changes', () => {
    const longer = setPause(TREE, 2, 1500);
    expect(flattenSteps(longer.events).map((event) => event.offsetMs)).toEqual([
      0, 1000, 2500, 3000, 4000,
    ]);
  });
});
