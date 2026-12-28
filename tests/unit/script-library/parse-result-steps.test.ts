import { describe, expect, it } from 'vitest';

import { parseRecording } from '../../../src/script-library/domain/parse-recording.ts';
import { parseEventsStrict } from '../../../src/script-library/domain/parse-events-strict.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { assertStep, extractStep } from '../../support/result-steps.ts';

type Raw = Record<string, unknown>;

function fileWith(events: readonly unknown[]): Raw {
  const base = JSON.parse(JSON.stringify(BASIC_RECORDING)) as Raw;
  return { ...base, schemaVersion: 3, events };
}

function parse(...events: readonly unknown[]) {
  return parseRecording(fileWith(events));
}

describe('src/script-library/domain/parse-result-steps.ts', () => {
  it('reads result steps and writes schema version 4', () => {
    const events = [extractStep(1), assertStep(2)];
    const recording = parse(...events);
    expect(recording.events).toEqual(events);
    expect(recording.schemaVersion).toBe(4);
  });

  it('keeps version 2 and the exact events without result steps', () => {
    const recording = parseRecording(fileWith(BASIC_RECORDING.events));
    expect(recording.schemaVersion).toBe(2);
  });

  it('refuses duplicate names anywhere in the tree', () => {
    const inner = assertStep(3, { name: 'price' });
    const branch = {
      kind: 'if',
      offsetMs: 2,
      pageId: 'page1',
      condition: assertStep(0).condition,
      then: [inner],
      else: [],
    };
    expect(() => parse(extractStep(1), branch)).toThrow(/name/u);
  });

  it('refuses an unknown transform and an unsafe pattern', () => {
    const unknown = extractStep(1, {
      transforms: [{ kind: 'shout' } as never],
    });
    const unsafe = extractStep(1, {
      transforms: [{ kind: 'match', pattern: '(a+)+', group: 0 }],
    });
    expect(() => parse(unknown)).toThrow(/transforms\[0\]/u);
    expect(() => parse(unsafe)).toThrow(/transforms\[0\]\.pattern/u);
  });

  it('refuses more than four transforms and a bad result name', () => {
    const trims = Array.from({ length: 5 }, () => ({ kind: 'trim' }) as const);
    expect(() => parse(extractStep(1, { transforms: trims }))).toThrow(
      /transforms/u,
    );
    expect(() => parse(extractStep(1, { name: '9bad' }))).toThrow(/name/u);
  });

  it('refuses a list above 100 items and a window above the maximum', () => {
    expect(() =>
      parse(extractStep(1, { multiple: { maxItems: 101 } })),
    ).toThrow(/maxItems/u);
    expect(() => parse(extractStep(1, { windowMs: 60_001 }))).toThrow(
      /windowMs/u,
    );
  });

  it.each(['count', 'exists'] as const)(
    'refuses multiple with a %s source',
    (kind) => {
      const bad = extractStep(1, {
        source: { kind },
        type: kind === 'count' ? 'number' : 'boolean',
        multiple: { maxItems: 2 },
      });
      expect(() => parse(bad)).toThrow(/multiple/u);
    },
  );

  it('reads money and match transforms with their options', () => {
    const step = extractStep(1, {
      type: 'money',
      transforms: [
        { kind: 'match', pattern: '(\\d+)', group: 1 },
        {
          kind: 'money',
          decimal: '.',
          group: ',',
          currency: 'USD',
          symbols: { US$: 'USD' },
        },
      ],
    });
    expect(parse(step).events).toEqual([step]);
  });

  it.each([
    ['currency', { currency: 'euro' }],
    ['symbols', { symbols: { '€': 'euro' } }],
  ])('refuses a money transform with a bad %s', (field, extra) => {
    const bad = extractStep(1, {
      type: 'money',
      transforms: [
        { kind: 'money', decimal: '.', group: ',', ...extra } as never,
      ],
    });
    expect(() => parse(bad)).toThrow(new RegExp(field, 'u'));
  });

  it('refuses a match group out of range', () => {
    const bad = extractStep(1, {
      transforms: [{ kind: 'match', pattern: 'a', group: 99 }],
    });
    expect(() => parse(bad)).toThrow(/group/u);
  });

  it('reads a comparison over an earlier number and refuses a list', () => {
    const number = {
      type: 'number',
      transforms: [{ kind: 'number', decimal: '.', group: '' }],
    } as const;
    const compare = assertStep(2, {
      condition: {
        windowMs: 0,
        predicate: {
          kind: 'not',
          predicate: {
            kind: 'result',
            name: 'price',
            comparison: '<',
            value: { kind: 'literal', number: 1 },
          },
        },
      },
    });
    expect(parse(extractStep(1, number), compare).events).toHaveLength(2);
    const list = extractStep(1, { ...number, multiple: { maxItems: 2 } });
    expect(() => parse(list, compare)).toThrow(/list price/u);
    expect(() => parse(compare)).toThrow(/price is not one/u);
  });

  it('refuses a number transform without a known decimal mark', () => {
    const bad = extractStep(1, {
      type: 'number',
      transforms: [{ kind: 'number', decimal: ';', group: '' } as never],
    });
    expect(() => parse(bad)).toThrow(/decimal/u);
  });

  it('refuses an extract whose type disagrees with its last transform', () => {
    const bad = extractStep(1, {
      type: 'money',
      transforms: [{ kind: 'trim' }],
    });
    expect(() => parse(bad)).toThrow(/type/u);
  });

  it('checks result steps strictly for a client that wrote them', () => {
    const extra = { ...extractStep(1), surprise: true, index: 0 };
    const problems = parseEventsStrict([extra]);
    expect(problems[0]?.path).toBe('events[0].surprise');
    expect(parseEventsStrict([{ ...extractStep(1), index: 0 }])).toEqual([]);
    expect(parseEventsStrict([{ ...assertStep(1), index: 0 }])).toEqual([]);
  });

  it('refuses more result steps than the limit', () => {
    const many = Array.from({ length: 21 }, (_each, index) =>
      extractStep(index + 1, { name: `r${String(index)}` }),
    );
    expect(() => parse(...many)).toThrow(/at most 20/u);
  });

  describe('result references', () => {
    const below = (name: string) =>
      assertStep(5, {
        name: 'isCheap',
        condition: {
          windowMs: 0,
          predicate: {
            kind: 'result',
            name,
            comparison: '<',
            value: { kind: 'literal', number: 1500 },
          },
        },
      });
    const numeric = extractStep(1, {
      type: 'number',
      transforms: [{ kind: 'number', decimal: '.', group: ',' }],
    });

    it('accepts an assertion over an earlier number result', () => {
      expect(parse(numeric, below('price')).schemaVersion).toBe(4);
    });

    it('refuses an unknown name, a later result and a string result', () => {
      expect(() => parse(numeric, below('other'))).toThrow(/other/u);
      expect(() => parse(below('price'), numeric)).toThrow(/price/u);
      expect(() => parse(extractStep(1), below('price'))).toThrow(/number/u);
    });

    it('refuses a list as the subject of a comparison', () => {
      const list = { ...numeric, multiple: { maxItems: 3 } };
      expect(() => parse(list, below('price'))).toThrow(/list/u);
    });
  });
});
