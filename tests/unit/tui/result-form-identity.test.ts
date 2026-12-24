import { describe, expect, it } from 'vitest';

import { ELEMENT_STATES } from '../../../src/script-library/domain/parse-leaves.ts';
import { parseRecording } from '../../../src/script-library/domain/parse-recording.ts';
import type { Predicate } from '../../../src/shared/domain/condition.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import {
  DECIMAL_MARKS,
  GROUP_MARKS,
  type Transform,
} from '../../../src/shared/domain/result-step.ts';
import { resultFormOf } from '../../../src/tui/domain/result-form-values.ts';
import {
  buildResult,
  resultRows,
  type ResultStep,
} from '../../../src/tui/domain/result-form.ts';
import {
  assertStep,
  extractStep,
  type ExtractStep,
} from '../../support/result-steps.ts';
import { recordingWith } from '../../support/tui-fixtures.ts';

const PAIRS = DECIMAL_MARKS.flatMap((decimal) =>
  GROUP_MARKS.filter((group) => group !== decimal).map((group) => ({
    decimal,
    group,
  })),
);

const target = (locator: Target['locator'], nth: number | null): Target => ({
  locator,
  nth,
  framePath: ['#shop'],
  description: 'The price',
});

const PADDED_ROLE = target(
  { name: ' Buy ', role: ' button ', kind: 'role' },
  1,
);

const TARGETS: Target[] = [
  target({ selector: '#price', kind: 'css' }, 2),
  target({ kind: 'test-id', testId: 'price' }, 0),
  PADDED_ROLE,
  target({ kind: 'label', text: '  spaced  ' }, null),
  target({ kind: 'text', text: 'x'.repeat(5000) }, null),
];

const match = (pattern: string, group: number): Transform => ({
  kind: 'match',
  pattern,
  group,
});

const typed = (transforms: Transform[]): Partial<ExtractStep> => {
  const last = transforms.at(-1)?.kind;
  const isTyped = ['number', 'money', 'boolean', 'date'].includes(last ?? '');
  return {
    transforms,
    type: isTyped ? (last as ExtractStep['type']) : 'string',
  };
};

const CHAINS: Transform[][] = [
  ...PAIRS.map((marks): Transform[] => [{ kind: 'number', ...marks }]),
  ...PAIRS.map((marks): Transform[] => [
    { kind: 'money', ...marks, currency: 'EUR', symbols: { '€': 'EUR' } },
  ]),
  [{ kind: 'money', decimal: ',', group: '.' }],
  [{ kind: 'date', formats: ['dd/MM/yyyy', 'iso'] }],
  [match('(a)', 1), match('b+', 0)],
  [
    { kind: 'trim' },
    { kind: 'collapse-whitespace' },
    { kind: 'lowercase' },
    { kind: 'boolean' },
  ],
];

const EXTRACTS: ExtractStep[] = [
  ...CHAINS.map((chain) => extractStep(10, typed(chain))),
  ...TARGETS.map((each) => extractStep(10, { target: each })),
  extractStep(10, {
    source: { kind: 'attribute', name: 'data-price' },
    multiple: { maxItems: 100 },
    isRequired: false,
    windowMs: 1,
  }),
  extractStep(10, { source: { kind: 'value' }, windowMs: 0 }),
  extractStep(10, { source: { kind: 'count' }, type: 'number' }),
  extractStep(10, { source: { kind: 'exists' }, type: 'boolean' }),
];

const predicates: Predicate[] = [
  ...TARGETS.flatMap((each) =>
    ELEMENT_STATES.map((state): Predicate => ({
      kind: 'element',
      target: each,
      state,
    })),
  ),
  {
    kind: 'url',
    operator: 'contains',
    value: { kind: 'literal', text: '/ok' },
    isCaseSensitive: false,
  },
  {
    kind: 'not',
    predicate: {
      kind: 'element',
      target: target({ kind: 'css', selector: '#buy' }, 3),
      state: 'visible',
    },
  },
];

const ASSERTS = predicates.map((predicate, at) =>
  assertStep(10, {
    condition: { windowMs: 1234, predicate },
    onFalse: at % 2 === 0 ? 'stop' : 'continue',
  }),
);

const saved = (step: ResultStep, values = resultFormOf(step).values) => {
  const built = buildResult(values, step);
  if (!built.isValid) throw new Error(built.message);
  return built.value;
};

describe('src/tui/domain/result-form.ts', () => {
  it('saves every untouched loader-valid step as it was', () => {
    const steps: ResultStep[] = [...EXTRACTS, ...ASSERTS];
    for (const step of steps) {
      expect(() => parseRecording(recordingWith([step]))).not.toThrow();
      expect(saved(step)).toEqual(step);
    }
  });

  it('keeps the target and the other matches when a field changes', () => {
    const step = extractStep(10, {
      ...typed([match('(a)', 1), match('b+', 0)]),
      target: PADDED_ROLE,
    });
    const values = { ...resultFormOf(step).values, pattern: '(c)' };

    expect(saved(step, values)).toEqual({
      ...step,
      transforms: [match('(c)', 1), match('b+', 0)],
    });
  });

  it('keeps showing the transforms after a slot set to none', () => {
    const values = {
      ...resultFormOf(
        extractStep(10, typed([{ kind: 'trim' }, { kind: 'lowercase' }])),
      ).values,
      transform1: 'none',
    };

    const ids = resultRows(false)(values).map((row) => row.id);

    expect(ids).toEqual(expect.arrayContaining(['transform2', 'transform3']));
  });
});
