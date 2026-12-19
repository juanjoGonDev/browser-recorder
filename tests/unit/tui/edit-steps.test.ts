import { describe, expect, it } from 'vitest';

import {
  flattenSteps,
  type RecordingEvent,
} from '../../../src/shared/domain/recording-event.ts';
import type { Condition } from '../../../src/shared/domain/condition.ts';
import {
  deleteStep,
  moveStep,
  pauseBefore,
  sendToOtherBranch,
  setFillText,
  setPause,
  setStepUrl,
  unwrapStep,
  wrapStep,
  type StepDraft,
  type TreeEdit,
} from '../../../src/tui/domain/edit-steps.ts';
import {
  clickAt,
  passwordFill,
  visibleIf,
} from '../../support/tui-fixtures.ts';

/** Clicks named A, B, C... at the given offsets. */
function draftAt(offsets: readonly number[], durationMs = 9000): StepDraft {
  return {
    events: offsets.map((offset, index) =>
      clickAt(offset, String.fromCodePoint(65 + index)),
    ),
    durationMs,
    inputs: [],
  };
}

/** Every step in run order, `if` steps by kind. */
function names(draft: StepDraft): string[] {
  return flattenSteps(draft.events).map((event) =>
    event.kind === 'click' ? event.target.description : event.kind,
  );
}

function offsets(draft: StepDraft): number[] {
  return flattenSteps(draft.events).map((event) => event.offsetMs);
}

/** `A if(B C | D) E`: the tree with each click by name. */
function shapeOf(events: readonly RecordingEvent[]): string {
  return events
    .map((event) => {
      if (event.kind === 'click') return event.target.description;
      if (event.kind !== 'if') return event.kind;
      return `if(${shapeOf(event.then)} | ${shapeOf(event.else)})`;
    })
    .join(' ');
}

function done(edit: TreeEdit | null): TreeEdit {
  if (edit === null) throw new Error('The edit was refused.');
  return edit;
}

function moved(draft: StepDraft, index: number, delta: -1 | 1): StepDraft {
  return done(moveStep(draft, index, delta)).draft;
}

/** if(2000) then [B 2500, C 3000] else [D 2600]; A 1000 before, E 4000 after. */
function branchy(): StepDraft {
  return {
    events: [
      clickAt(1000, 'A'),
      visibleIf(
        2000,
        [clickAt(2500, 'B'), clickAt(3000, 'C')],
        [clickAt(2600, 'D')],
      ),
      clickAt(4000, 'E'),
    ],
    durationMs: 5000,
    inputs: [],
  };
}

const URL_CONDITION: Condition = {
  predicate: {
    kind: 'url',
    operator: 'contains',
    value: { kind: 'literal', text: '/' },
    isCaseSensitive: true,
  },
  windowMs: 5000,
};

/** An `if` nested `levels` deep around one click. */
function nested(levels: number): RecordingEvent {
  return levels === 0 ? clickAt(0, 'Deep') : visibleIf(0, [nested(levels - 1)]);
}

const GOTO_URL = 'https://shop.test/';
const GOTO: RecordingEvent = {
  kind: 'goto',
  offsetMs: 500,
  pageId: 'page1',
  url: GOTO_URL,
};

describe('src/tui/domain/edit-steps.ts', () => {
  describe('pauseBefore', () => {
    it('measures from the previous step, and from the start for the first', () => {
      const { events } = draftAt([400, 1000, 3500]);
      expect(pauseBefore(events, 0)).toBe(400);
      expect(pauseBefore(events, 1)).toBe(600);
      expect(pauseBefore(events, 2)).toBe(2500);
    });

    it('never goes below zero on a file whose offsets decrease', () => {
      expect(pauseBefore(draftAt([2000, 1500]).events, 1)).toBe(0);
    });
  });

  describe('deleteStep', () => {
    it('keeps the offset of every other step and the duration', () => {
      const deleted = deleteStep(draftAt([0, 1000, 3000], 4000), 1);
      expect(names(deleted)).toEqual(['A', 'C']);
      expect(offsets(deleted)).toEqual([0, 3000]);
      expect(deleted.durationMs).toBe(4000);
    });

    it('deletes the first and the last step', () => {
      expect(names(deleteStep(draftAt([0, 1000, 3000]), 0))).toEqual([
        'B',
        'C',
      ]);
      expect(names(deleteStep(draftAt([0, 1000, 3000]), 2))).toEqual([
        'A',
        'B',
      ]);
    });

    it('returns the same draft for an index outside the steps', () => {
      const draft = draftAt([0]);
      expect(deleteStep(draft, 1)).toBe(draft);
      expect(deleteStep(draft, -1)).toBe(draft);
    });
  });

  describe('moveStep', () => {
    it('swaps with the step above and both keep their pauses', () => {
      const result = moved(draftAt([1000, 1500, 4000], 5000), 2, -1);
      expect(names(result)).toEqual(['A', 'C', 'B']);
      expect(offsets(result)).toEqual([1000, 3500, 4000]);
      expect(pauseBefore(result.events, 1)).toBe(2500);
      expect(pauseBefore(result.events, 2)).toBe(500);
      expect(result.durationMs).toBe(5000);
    });

    it('swaps with the step below, counting the first pause from the start', () => {
      const result = moved(draftAt([300, 1000, 1200]), 0, 1);
      expect(names(result)).toEqual(['B', 'A', 'C']);
      expect(offsets(result)).toEqual([700, 1000, 1200]);
    });

    it('keeps offsets non-decreasing when the file had a decreasing pair', () => {
      const result = moved(draftAt([1000, 5000, 4000]), 1, 1);
      expect(names(result)).toEqual(['A', 'C', 'B']);
      expect(offsets(result)).toEqual([1000, 1000, 4000]);
    });

    it('refuses a move past either end', () => {
      const draft = draftAt([0, 1000]);
      expect(moveStep(draft, 0, -1)).toBeNull();
      expect(moveStep(draft, 1, 1)).toBeNull();
    });

    it('moves an if with its branches as one block', () => {
      const edit = done(moveStep(branchy(), 1, 1));
      expect(shapeOf(edit.draft.events)).toBe('A E if(B C | D)');
      // E keeps its 1000 ms pause, now after A, and the if its own after E.
      expect(offsets(edit.draft)).toEqual([1000, 2000, 3000, 3500, 4000, 3600]);
      expect(edit.selected).toBe(2);
    });
  });

  describe('steps in branches', () => {
    it('measures the first step of a branch from the if and the next step from the block end', () => {
      const { events } = branchy();
      expect(pauseBefore(events, 2)).toBe(500);
      expect(pauseBefore(events, 3)).toBe(500);
      expect(pauseBefore(events, 4)).toBe(600);
      expect(pauseBefore(events, 5)).toBe(1000);
    });

    it('deletes a step of a branch, or the if with every step inside it', () => {
      expect(names(deleteStep(branchy(), 3))).toEqual([
        'A',
        'if',
        'B',
        'D',
        'E',
      ]);
      expect(names(deleteStep(branchy(), 1))).toEqual(['A', 'E']);
    });

    it('swaps inside a branch and crosses branch edges one slot at a time', () => {
      const steps = [
        [2, 1, 'A if(C B | D) E', 3],
        [3, 1, 'A if(B | C D) E', 3],
        [4, 1, 'A if(B C | ) D E', 4],
        [4, -1, 'A if(B C D | ) E', 4],
        [2, -1, 'A B if(C | D) E', 1],
        [0, 1, 'if(A B C | D) E', 1],
        [5, -1, 'A if(B C | D E)', 5],
      ] as const;
      for (const [from, delta, shape, selected] of steps) {
        const edit = done(moveStep(branchy(), from, delta));
        expect(shapeOf(edit.draft.events)).toBe(shape);
        expect(edit.selected).toBe(selected);
      }
    });

    it('never changes an offset when a step crosses into or out of a branch', () => {
      const before = [...offsets(branchy())].sort((a, b) => a - b);
      const edit = done(moveStep(branchy(), 4, 1));
      expect([...offsets(edit.draft)].sort((a, b) => a - b)).toEqual(before);
    });

    it('refuses to nest an if deeper than the deepest if allowed', () => {
      const tooDeep: StepDraft = {
        events: [nested(4), nested(1)],
        durationMs: 0,
        inputs: [],
      };
      expect(moveStep(tooDeep, 0, 1)).toBeNull();
      const deepest: StepDraft = {
        events: [nested(3), nested(1)],
        durationMs: 0,
        inputs: [],
      };
      expect(shapeOf(moved(deepest, 0, 1).events)).toBe(
        'if(if(if(if(Deep | ) | ) | ) Deep | )',
      );
    });

    it('wraps a step and its follow-ups in an if and selects the if', () => {
      const dialog: RecordingEvent = {
        kind: 'dialog',
        offsetMs: 1100,
        pageId: 'page1',
        dialogType: 'confirm',
        message: 'Sure?',
        defaultValue: '',
        ordinal: 1,
        action: 'accept',
        promptText: null,
      };
      const draft: StepDraft = {
        events: [clickAt(1000, 'A'), dialog, clickAt(2000, 'B')],
        durationMs: 3000,
        inputs: [],
      };
      const edit = done(wrapStep(draft, 0, URL_CONDITION));
      expect(names(edit.draft)).toEqual(['if', 'A', 'dialog', 'B']);
      expect(offsets(edit.draft)).toEqual([1000, 1000, 1100, 2000]);
      expect(edit.draft.events[0]).toMatchObject({
        condition: URL_CONDITION,
        else: [],
      });
      expect(edit.selected).toBe(0);
      expect(
        wrapStep(
          { events: [nested(4)], durationMs: 0, inputs: [] },
          4,
          URL_CONDITION,
        ),
      ).toBeNull();
    });

    it('unwraps an if into its then steps followed by its else steps', () => {
      const edit = done(unwrapStep(branchy(), 1));
      expect(names(edit.draft)).toEqual(['A', 'B', 'C', 'D', 'E']);
      expect(edit.selected).toBe(1);
      expect(unwrapStep(branchy(), 0)).toBeNull();
    });

    it('sends a step to the near end of the other branch', () => {
      const toElse = done(sendToOtherBranch(branchy(), 2));
      expect(names(toElse.draft)).toEqual(['A', 'if', 'C', 'B', 'D', 'E']);
      expect(toElse.selected).toBe(3);
      const toThen = done(sendToOtherBranch(branchy(), 4));
      expect(names(toThen.draft)).toEqual(['A', 'if', 'B', 'C', 'D', 'E']);
      expect(toThen.draft.events[1]).toMatchObject({ else: [] });
      expect(sendToOtherBranch(branchy(), 0)).toBeNull();
    });

    it('shifts later steps of the branch and the steps after the block by the change of its end', () => {
      const changed = setPause(branchy(), 3, 1500);
      expect(offsets(changed)).toEqual([1000, 2000, 2500, 4000, 2600, 5000]);
      expect(changed.durationMs).toBe(6000);
    });

    it('edits the text of a fill inside a branch', () => {
      const draft: StepDraft = {
        events: [visibleIf(0, [passwordFill(800, 'old')])],
        durationMs: 1000,
        inputs: [],
      };
      expect(flattenSteps(setFillText(draft, 1, 'new').events)[1]).toEqual(
        passwordFill(800, 'new'),
      );
    });
  });

  describe('setPause', () => {
    it('shifts the step, every later step and the duration', () => {
      const changed = setPause(draftAt([0, 1000, 3000], 4000), 1, 2500);
      expect(offsets(changed)).toEqual([0, 2500, 4500]);
      expect(changed.durationMs).toBe(5500);
    });

    it('shortens a pause and never leaves the duration before the last step', () => {
      const changed = setPause(draftAt([0, 1000, 3000], 3000), 2, 0);
      expect(offsets(changed)).toEqual([0, 1000, 1000]);
      expect(changed.durationMs).toBe(1000);
      const longer = setPause(draftAt([0, 1000], 900), 1, 1500);
      expect(longer.durationMs).toBe(1500);
    });

    it('places the step exactly its pause after the previous one', () => {
      const changed = setPause(draftAt([2000, 1500, 1800]), 1, 100);
      expect(offsets(changed)).toEqual([2000, 2100, 2400]);
    });

    it('returns the same draft when the pause does not change', () => {
      const draft = draftAt([0, 1000]);
      expect(setPause(draft, 1, 1000)).toBe(draft);
      expect(setPause(draft, 5, 1000)).toBe(draft);
    });
  });

  describe('setFillText', () => {
    it('replaces the typed text and nothing else', () => {
      const draft: StepDraft = {
        events: [clickAt(0), passwordFill(800, 'old')],
        durationMs: 1000,
        inputs: [],
      };
      const changed = setFillText(draft, 1, 'new');
      expect(changed.events[1]).toEqual(passwordFill(800, 'new'));
      expect(changed.events[0]).toBe(draft.events[0]);
    });

    it('ignores a step that is not a fill or text that is unchanged', () => {
      const draft: StepDraft = {
        events: [clickAt(0), passwordFill(800, 'same')],
        durationMs: 1000,
        inputs: [],
      };
      expect(setFillText(draft, 0, 'text')).toBe(draft);
      expect(setFillText(draft, 1, 'same')).toBe(draft);
    });
  });

  describe('setStepUrl', () => {
    it('replaces the URL of a goto or a wait-for-url', () => {
      const wait: RecordingEvent = {
        ...GOTO,
        kind: 'wait-for-url',
        url: GOTO_URL,
      };
      const draft: StepDraft = {
        events: [GOTO, wait],
        durationMs: 600,
        inputs: [],
      };
      expect(setStepUrl(draft, 0, 'https://shop.test/a').events[0]).toEqual({
        ...GOTO,
        url: 'https://shop.test/a',
      });
      expect(setStepUrl(draft, 1, 'https://shop.test/b').events[1]).toEqual({
        ...wait,
        url: 'https://shop.test/b',
      });
    });

    it('ignores any other step and an unchanged URL', () => {
      const draft: StepDraft = {
        events: [clickAt(0), GOTO],
        durationMs: 600,
        inputs: [],
      };
      expect(setStepUrl(draft, 0, 'https://shop.test/')).toBe(draft);
      expect(setStepUrl(draft, 1, GOTO_URL)).toBe(draft);
    });
  });
});
