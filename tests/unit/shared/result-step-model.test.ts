import { describe, expect, it } from 'vitest';

import { evaluateEdit } from '../../../src/script-library/application/evaluate-edit.ts';
import { describeStep } from '../../../src/shared/domain/describe-step.ts';
import {
  flattenSteps,
  resultSteps,
} from '../../../src/shared/domain/recording-event.ts';
import {
  canRepeat,
  isFollowUp,
} from '../../../src/shared/domain/step-kinds.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { assertStep, extractStep } from '../../support/result-steps.ts';
import { repeatUntil } from '../../support/workflow-steps.ts';

describe('result steps in the shared model', () => {
  it('flattens result steps inside a repeat and lists them in run order', () => {
    const body = [extractStep(2), assertStep(3)];
    const events = [repeatUntil(1, body)];
    expect(flattenSteps(events)).toHaveLength(3);
    expect(resultSteps(events).map((step) => step.name)).toEqual([
      'price',
      'isAvailable',
    ]);
  });

  it('treats results as observation: no pause, allowed in a repeat', () => {
    expect(isFollowUp(extractStep(1))).toBe(true);
    expect(isFollowUp(assertStep(1))).toBe(true);
    expect(canRepeat('extract')).toBe(true);
    expect(canRepeat('assert')).toBe(true);
  });

  it('describes a result by name and what it reads, never a literal', () => {
    expect(describeStep(extractStep(1)).target).toBe(
      'price (string): text of Price',
    );
    const stopping = assertStep(1, { onFalse: 'stop' });
    expect(describeStep(stopping).target).toContain('stop when false');
  });

  it('accepts a result step through the edit evaluation', () => {
    const events = [...BASIC_RECORDING.events, extractStep(900)];
    const evaluated = evaluateEdit(
      { renderScript: () => '', hiderOf: () => (text) => text },
      BASIC_RECORDING,
      { kind: 'ready', events, inputs: undefined, warnings: [] },
    );
    expect(evaluated.kind).toBe('valid');
  });
});
