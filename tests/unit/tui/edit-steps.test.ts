import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  deleteStep,
  moveStep,
  pauseBefore,
  setFillText,
  setPause,
  setStepUrl,
  type StepDraft,
} from '../../../src/tui/domain/edit-steps.ts';
import { clickAt, passwordFill } from '../../support/tui-fixtures.ts';

/** Clicks named A, B, C... at the given offsets. */
function draftAt(offsets: readonly number[], durationMs = 9000): StepDraft {
  return {
    events: offsets.map((offset, index) =>
      clickAt(offset, String.fromCodePoint(65 + index)),
    ),
    durationMs,
  };
}

function names(draft: StepDraft): string[] {
  return draft.events.map((event) =>
    event.kind === 'click' ? event.target.description : event.kind,
  );
}

function offsets(draft: StepDraft): number[] {
  return draft.events.map((event) => event.offsetMs);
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
      const moved = moveStep(draftAt([1000, 1500, 4000], 5000), 2, -1);
      expect(names(moved)).toEqual(['A', 'C', 'B']);
      expect(offsets(moved)).toEqual([1000, 3500, 4000]);
      expect(pauseBefore(moved.events, 1)).toBe(2500);
      expect(pauseBefore(moved.events, 2)).toBe(500);
      expect(moved.durationMs).toBe(5000);
    });

    it('swaps with the step below, counting the first pause from the start', () => {
      const moved = moveStep(draftAt([300, 1000, 1200]), 0, 1);
      expect(names(moved)).toEqual(['B', 'A', 'C']);
      expect(offsets(moved)).toEqual([700, 1000, 1200]);
    });

    it('keeps offsets non-decreasing when the file had a decreasing pair', () => {
      const moved = moveStep(draftAt([1000, 5000, 4000]), 1, 1);
      expect(names(moved)).toEqual(['A', 'C', 'B']);
      expect(offsets(moved)).toEqual([1000, 1000, 4000]);
    });

    it('returns the same draft past either end', () => {
      const draft = draftAt([0, 1000]);
      expect(moveStep(draft, 0, -1)).toBe(draft);
      expect(moveStep(draft, 1, 1)).toBe(draft);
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
      };
      const changed = setFillText(draft, 1, 'new');
      expect(changed.events[1]).toEqual(passwordFill(800, 'new'));
      expect(changed.events[0]).toBe(draft.events[0]);
    });

    it('ignores a step that is not a fill or text that is unchanged', () => {
      const draft: StepDraft = {
        events: [clickAt(0), passwordFill(800, 'same')],
        durationMs: 1000,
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
      const draft: StepDraft = { events: [GOTO, wait], durationMs: 600 };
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
      const draft: StepDraft = { events: [clickAt(0), GOTO], durationMs: 600 };
      expect(setStepUrl(draft, 0, 'https://shop.test/')).toBe(draft);
      expect(setStepUrl(draft, 1, GOTO_URL)).toBe(draft);
    });
  });
});
