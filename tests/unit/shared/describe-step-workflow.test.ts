import { describe, expect, it } from 'vitest';

import {
  describeCondition,
  describeStep,
} from '../../../src/shared/domain/describe-step.ts';
import {
  pickFirst,
  repeatUntil,
  slotCondition,
  SLOT_ON_OR_AFTER_FROM,
  SLOTS,
} from '../../support/workflow-steps.ts';
import { clickAt } from '../../support/tui-fixtures.ts';

const CHECK_TEXT = 'is enabled and date in data-date on or after {from}';

describe('src/shared/domain/describe-step.ts', () => {
  it('describes a some predicate by its target and its candidate check', () => {
    expect(describeCondition(slotCondition())).toBe(
      `some of slot buttons where ${CHECK_TEXT}`,
    );
  });

  it('describes every candidate check shape without a target', () => {
    const description = describeCondition({
      windowMs: 0,
      predicate: {
        kind: 'some',
        target: SLOTS,
        maxCandidates: 5,
        where: {
          kind: 'any',
          predicates: [
            { kind: 'not', predicate: { kind: 'element', state: 'exists' } },
            {
              kind: 'text',
              source: { kind: 'text' },
              operator: 'contains',
              value: { kind: 'literal', text: 'Free' },
              isCaseSensitive: false,
            },
            {
              kind: 'number',
              source: { kind: 'value' },
              comparison: '>=',
              value: { kind: 'literal', number: 3 },
            },
          ],
        },
      },
    });
    expect(description).toBe(
      'some of slot buttons where not (exists) or text contains "Free" (any case) or number in value >= 3',
    );
  });

  it('describes a pick-first by what it picks and how it acts', () => {
    expect(describeStep(pickFirst(0))).toEqual({
      kind: 'pick-first',
      target: `first of slot buttons where ${CHECK_TEXT}`,
    });
  });

  it('never shows the text a picked fill types, only its inputs', () => {
    const typed = describeStep(
      pickFirst(0, {
        where: { kind: 'element', state: 'visible' },
        action: { kind: 'fill', value: 'hunter2' },
      }),
    );
    expect(typed.target).toBe('first of slot buttons where is visible, fill');
    const bound = describeStep(
      pickFirst(0, {
        where: SLOT_ON_OR_AFTER_FROM,
        action: { kind: 'fill', value: { kind: 'input', name: 'who' } },
      }),
    );
    expect(bound.target).toBe(
      `first of slot buttons where ${CHECK_TEXT}, fill {who}`,
    );
  });

  it('describes a repeat by its condition, its window and its bound', () => {
    expect(describeStep(repeatUntil(0, [clickAt(1)]))).toEqual({
      kind: 'repeat',
      target: `until some of slot buttons where ${CHECK_TEXT} within 3 s, at most 12 times`,
    });
  });
});
