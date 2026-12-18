import { describe, expect, it } from 'vitest';

import { flattenSteps } from '../../../src/shared/domain/recording-event.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import type { StepDraft } from '../../../src/tui/domain/edit-steps.ts';
import {
  bodyRefusal,
  convertToPick,
  wrapInRepeat,
  type WorkflowEdit,
} from '../../../src/tui/domain/edit-workflow-steps.ts';
import { clickAt, passwordFill } from '../../support/tui-fixtures.ts';
import { repeatUntil } from '../../support/workflow-steps.ts';

const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};

function draftOf(
  events: StepDraft['events'],
  inputs: StepDraft['inputs'] = [],
): StepDraft {
  return { events, durationMs: 9000, inputs };
}

function edit(result: WorkflowEdit) {
  if (!result.isValid) throw new Error(result.message);
  return result.edit;
}

function message(result: WorkflowEdit): string {
  if (result.isValid) throw new Error('accepted');
  return result.message;
}

describe('src/tui/domain/edit-workflow-steps.ts', () => {
  it('turns a click into a pick-first that waits for an enabled match', () => {
    const draft = draftOf([clickAt(0, 'Slot'), clickAt(900, 'Next')]);
    const { draft: next, selected } = edit(convertToPick(draft, 0));
    expect(selected).toBe(0);
    expect(next.events[0]).toEqual({
      kind: 'pick-first',
      offsetMs: 0,
      pageId: 'page1',
      target: {
        locator: { kind: 'css', selector: '#x' },
        nth: null,
        framePath: [],
        description: 'Slot',
      },
      where: { kind: 'element', state: 'enabled' },
      action: { kind: 'click' },
      windowMs: 5000,
      maxCandidates: 100,
      ifNone: 'fail',
    });
    expect(next.events[1]).toBe(draft.events[1]);
  });

  it('checks for a date on or after the first date input when there is one', () => {
    const draft = draftOf(
      [clickAt(0)],
      [{ ...FROM, name: 'to', type: 'string' } as InputDeclaration, FROM],
    );
    const { draft: next } = edit(convertToPick(draft, 0));
    expect(next.events[0]).toMatchObject({
      where: {
        kind: 'date',
        formats: ['iso', 'dd/MM/yyyy', 'd MMMM yyyy'],
        range: { kind: 'on-or-after', date: { kind: 'input', name: 'from' } },
      },
    });
  });

  it('keeps the typed text of a fill and refuses a password and other steps', () => {
    const fill = {
      ...passwordFill(0, 'x'),
      isSensitive: false,
      value: 'hello',
    } as const;
    const { draft } = edit(convertToPick(draftOf([fill]), 0));
    expect(draft.events[0]).toMatchObject({
      action: { kind: 'fill', value: 'hello' },
    });
    expect(message(convertToPick(draftOf([passwordFill(0, 'x')]), 0))).toMatch(
      /password/u,
    );
    const pick = edit(convertToPick(draftOf([clickAt(0)]), 0)).draft;
    expect(message(convertToPick(pick, 0))).toBe(
      'Only a click or a fill can pick the first match.',
    );
  });

  it('wraps a step in a repeat that waits for the next target', () => {
    const draft = draftOf([clickAt(0, 'Next month'), clickAt(900, 'Slot')]);
    const { draft: next, selected } = edit(wrapInRepeat(draft, 0));
    expect(selected).toBe(0);
    expect(next.events[0]).toMatchObject({
      kind: 'repeat',
      offsetMs: 0,
      maxIterations: 12,
      ifExhausted: 'fail',
      until: {
        windowMs: 5000,
        predicate: { kind: 'element', state: 'visible' },
      },
    });
    expect(flattenSteps(next.events).map((step) => step.offsetMs)).toEqual([
      0, 0, 900,
    ]);
  });

  it('refuses a repeat with nothing after it or with a step a body cannot hold', () => {
    expect(message(wrapInRepeat(draftOf([clickAt(0)]), 0))).toMatch(
      /later step/u,
    );
    const dialog = {
      kind: 'dialog',
      offsetMs: 0,
      pageId: 'page1',
      dialogType: 'alert',
      message: 'Hi',
      defaultValue: '',
      ordinal: 1,
      action: 'accept',
      promptText: null,
    } as const;
    expect(message(wrapInRepeat(draftOf([dialog, clickAt(5)]), 0))).toBe(
      'A dialog cannot go inside a repeat.',
    );
    expect(message(wrapInRepeat(draftOf([clickAt(0)]), 9))).toBe(
      'Select a step to repeat.',
    );
  });

  it('refuses a wrap that would nest too deep', () => {
    let tree = repeatUntil(0, [clickAt(0)]);
    for (let level = 0; level < 3; level += 1) {
      tree = repeatUntil(0, [tree]);
    }
    expect(message(wrapInRepeat(draftOf([tree, clickAt(1)]), 0))).toBe(
      'Nesting is limited to 4 levels.',
    );
  });

  it('explains why a step cannot move into a body', () => {
    const dialog = {
      kind: 'dialog',
      offsetMs: 0,
      pageId: 'page1',
      dialogType: 'alert',
      message: 'Hi',
      defaultValue: '',
      ordinal: 1,
      action: 'accept',
      promptText: null,
    } as const;
    const draft = draftOf([
      dialog,
      repeatUntil(10, [clickAt(20)]),
      clickAt(30),
    ]);
    expect(bodyRefusal(draft, 0, 1)).toBe(
      'A dialog cannot go inside a repeat.',
    );
    expect(bodyRefusal(draft, 3, -1)).toBeNull();
    expect(bodyRefusal(draft, 3, 1)).toBeNull();
    expect(bodyRefusal(draft, 9, 1)).toBeNull();
  });
});
