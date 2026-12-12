import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import {
  addInput,
  deleteInput,
  replaceInput,
  stepsUsing,
} from '../../../src/tui/domain/edit-inputs.ts';
import type { StepDraft } from '../../../src/tui/domain/edit-steps.ts';
import { clickAt, visibleIf } from '../../support/tui-fixtures.ts';
import { pickFirst, repeatUntil } from '../../support/workflow-steps.ts';

const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};
const PEOPLE: InputDeclaration = {
  name: 'people',
  type: 'number',
  isRequired: false,
  default: 1,
};

const GOTO_FROM: RecordingEvent = {
  kind: 'goto',
  offsetMs: 0,
  pageId: 'page1',
  url: { kind: 'template', text: 'https://shop.test/?d={from}' },
};

function draftOf(
  events: readonly RecordingEvent[],
  inputs: readonly InputDeclaration[] = [FROM, PEOPLE],
): StepDraft {
  return { events, durationMs: 9000, inputs };
}

function refusal(result: ReturnType<typeof addInput>): string {
  if (result.isValid) throw new Error('The edit was accepted.');
  return result.message;
}

describe('src/tui/domain/edit-inputs.ts', () => {
  it('numbers the steps that use an input in run order, branches included', () => {
    const events = [
      clickAt(0),
      GOTO_FROM,
      visibleIf(10, [clickAt(11), pickFirst(12)]),
      repeatUntil(20, [clickAt(21)]),
    ];
    expect(stepsUsing(events, 'from')).toEqual([2, 5, 6]);
    expect(stepsUsing(events, 'people')).toEqual([]);
  });

  it('adds an input at the end as a new inputs array', () => {
    const draft = draftOf([clickAt(0)], [FROM]);
    const added = addInput(draft, PEOPLE);
    expect(added.isValid && added.value.inputs).toEqual([FROM, PEOPLE]);
    expect(added.isValid && added.value.events).toBe(draft.events);
    expect(draft.inputs).toEqual([FROM]);
  });

  it('refuses a name another input already has', () => {
    const draft = draftOf([clickAt(0)]);
    expect(refusal(addInput(draft, { ...PEOPLE, name: 'from' }))).toBe(
      'There is already an input named from.',
    );
    expect(refusal(replaceInput(draft, 1, { ...PEOPLE, name: 'from' }))).toBe(
      'There is already an input named from.',
    );
  });

  it('replaces an input in place and keeps the order', () => {
    const draft = draftOf([clickAt(0)]);
    const wider = { ...PEOPLE, max: 8 };
    const replaced = replaceInput(draft, 1, wider);
    expect(replaced.isValid && replaced.value.inputs).toEqual([FROM, wider]);
  });

  it('refuses to rename an input a step uses, naming the steps', () => {
    const draft = draftOf([clickAt(0), GOTO_FROM, pickFirst(10)]);
    expect(refusal(replaceInput(draft, 0, { ...FROM, name: 'start' }))).toBe(
      'Input from is used by steps 2 and 3, so it keeps its name.',
    );
    const kept = replaceInput(draft, 0, { ...FROM, isRequired: true });
    expect(kept.isValid).toBe(true);
  });

  it('deletes an unused input and refuses a used one', () => {
    const draft = draftOf([clickAt(0), GOTO_FROM]);
    const deleted = deleteInput(draft, 1);
    expect(deleted.isValid && deleted.value.inputs).toEqual([FROM]);
    const used = deleteInput(draft, 0);
    expect(refusal(used)).toBe('Input from is used by step 2.');
  });

  it('names three or more steps with commas and an and', () => {
    const events = [GOTO_FROM, GOTO_FROM, GOTO_FROM].map((step, at) => ({
      ...step,
      offsetMs: at,
    }));
    expect(refusal(deleteInput(draftOf(events), 0))).toBe(
      'Input from is used by steps 1, 2 and 3.',
    );
  });

  it('ignores an input that is not there', () => {
    const draft = draftOf([clickAt(0)]);
    expect(deleteInput(draft, 5)).toEqual({ isValid: true, value: draft });
  });
});
