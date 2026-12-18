import { describe, expect, it } from 'vitest';

import type { Condition } from '../../../src/shared/domain/condition.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import {
  conditionForm,
  cycleClause,
  formRows,
  newClause,
  type ConditionForm,
} from '../../../src/tui/domain/condition-form.ts';
import {
  buildCondition,
  checkFillText,
  checkStepUrl,
  formatSeconds,
  parsePause,
} from '../../../src/tui/domain/editor-input.ts';
import { ACCEPT_TARGET } from '../../support/tui-fixtures.ts';

const PAUSE_HELP = 'Type the pause in seconds, for example 1.5 (0 to 3600).';

describe('src/tui/domain/editor-input.ts', () => {
  describe('parsePause', () => {
    it('reads whole and decimal seconds as milliseconds', () => {
      expect(parsePause('2')).toEqual({ isValid: true, value: 2000 });
      expect(parsePause('1.5')).toEqual({ isValid: true, value: 1500 });
      expect(parsePause('0.007')).toEqual({ isValid: true, value: 7 });
      expect(parsePause(' 3600 ')).toEqual({ isValid: true, value: 3_600_000 });
    });

    it('accepts a decimal comma', () => {
      expect(parsePause('2,25')).toEqual({ isValid: true, value: 2250 });
    });

    it('refuses anything that is not a bounded number of seconds', () => {
      for (const text of ['', '-1', '1.2345', 'abc', '3600.001', '1e3', '.5']) {
        expect(parsePause(text)).toEqual({
          isValid: false,
          message: PAUSE_HELP,
        });
      }
    });
  });

  describe('formatSeconds', () => {
    it('shows milliseconds as seconds without trailing zeros', () => {
      expect(formatSeconds(1204)).toBe('1.204');
      expect(formatSeconds(250)).toBe('0.25');
      expect(formatSeconds(3000)).toBe('3');
      expect(formatSeconds(0)).toBe('0');
    });

    it('rounds a fractional millisecond and round-trips through parsePause', () => {
      expect(formatSeconds(1499.6)).toBe('1.5');
      expect(parsePause(formatSeconds(83_017))).toEqual({
        isValid: true,
        value: 83_017,
      });
    });
  });

  describe('checkStepUrl', () => {
    it('keeps a trimmed http or https URL', () => {
      expect(checkStepUrl('  https://shop.test/cart ')).toEqual({
        isValid: true,
        value: 'https://shop.test/cart',
      });
      expect(checkStepUrl('http://localhost:3000/')).toEqual({
        isValid: true,
        value: 'http://localhost:3000/',
      });
    });

    it('refuses other schemes and text that is not a URL', () => {
      for (const text of [
        'ftp://shop.test/',
        'javascript:alert(1)',
        'shop',
        '',
      ]) {
        expect(checkStepUrl(text)).toEqual({
          isValid: false,
          message: 'Type an http or https URL.',
        });
      }
    });
  });

  describe('checkFillText', () => {
    it('keeps any text of a plain field, even empty', () => {
      expect(checkFillText(' two words ', false)).toEqual({
        isValid: true,
        value: ' two words ',
      });
      expect(checkFillText('', false)).toEqual({ isValid: true, value: '' });
    });

    it('refuses an empty password, which nobody could see was erased', () => {
      expect(checkFillText('', true)).toEqual({
        isValid: false,
        message: 'Type the new password, or press esc to keep the current one.',
      });
      expect(checkFillText('s3cret', true)).toEqual({
        isValid: true,
        value: 's3cret',
      });
    });
  });
});

// The condition form is edited through the same editor fields.
describe('src/tui/domain/condition-form.ts', () => {
  const slot: Target = {
    locator: { kind: 'css', selector: '#slot' },
    nth: null,
    framePath: ['iframe#cal'],
    description: 'Slot',
  };
  const targets = [ACCEPT_TARGET, slot];

  function formOf(condition: Condition): ConditionForm {
    const form = conditionForm(condition, targets);
    if (form === null) throw new Error('The form refused the condition.');
    return form;
  }

  function withClause(
    form: ConditionForm,
    changes: Partial<ConditionForm['clauses'][number]>,
  ): ConditionForm {
    const [first = newClause(targets.length)] = form.clauses;
    return { ...form, clauses: [{ ...first, ...changes }] };
  }

  const banner: Condition = {
    predicate: { kind: 'element', target: ACCEPT_TARGET, state: 'visible' },
    windowMs: 5000,
  };
  const mixed: Condition = {
    predicate: {
      kind: 'any',
      predicates: [
        {
          kind: 'not',
          predicate: {
            kind: 'text',
            target: slot,
            source: { kind: 'attribute', name: 'data-day' },
            operator: 'matches',
            value: { kind: 'literal', text: '^1[0-9]' },
            isCaseSensitive: false,
          },
        },
        {
          kind: 'date',
          target: slot,
          source: { kind: 'text' },
          formats: ['d MMMM yyyy', 'dd/MM/yyyy'],
          range: {
            kind: 'between',
            from: { kind: 'relative', days: -1 },
            to: { kind: 'absolute', date: '2026-12-31' },
          },
        },
        {
          kind: 'number',
          target: slot,
          source: { kind: 'value' },
          comparison: '>=',
          value: { kind: 'literal', number: 1.5 },
        },
        {
          kind: 'url',
          operator: 'equals',
          value: { kind: 'literal', text: 'https://shop.test/' },
          isCaseSensitive: true,
        },
        {
          kind: 'count',
          target: ACCEPT_TARGET,
          comparison: '<',
          value: { kind: 'literal', number: 3 },
        },
      ],
    },
    windowMs: 1500,
  };

  it.each([
    1.234, -1.234, 12345.678, 0.123, 1e-7, 1.5e-10, 1e21, 123456789.012,
  ])('reopens the threshold %s without changing it', (threshold) => {
    const condition: Condition = {
      windowMs: 1000,
      predicate: {
        kind: 'number',
        target: slot,
        source: { kind: 'value' },
        comparison: '>=',
        value: { kind: 'literal', number: threshold },
      },
    };
    expect(buildCondition(formOf(condition))).toEqual({
      isValid: true,
      value: condition,
    });
  });

  it('opens a condition as clauses and builds the very same condition back', () => {
    expect(buildCondition(formOf(banner))).toEqual({
      isValid: true,
      value: banner,
    });
    expect(buildCondition(formOf(mixed))).toEqual({
      isValid: true,
      value: mixed,
    });
    expect(formOf(mixed).window).toBe('1.5');
  });

  it('refuses a condition nested deeper than one group', () => {
    const nested: Condition = {
      predicate: { kind: 'not', predicate: mixed.predicate },
      windowMs: 0,
    };
    expect(conditionForm(nested, targets)).toBeNull();
  });

  it('leaves a condition that uses an input to the file', () => {
    const people = { kind: 'input', name: 'people' } as const;
    const onInputs: Condition[] = [
      { predicate: { kind: 'input-is-true', name: 'book' }, windowMs: 0 },
      {
        predicate: {
          kind: 'url',
          operator: 'contains',
          value: people,
          isCaseSensitive: true,
        },
        windowMs: 0,
      },
      {
        predicate: {
          kind: 'all',
          predicates: [
            banner.predicate,
            {
              kind: 'count',
              target: ACCEPT_TARGET,
              comparison: '=',
              value: people,
            },
          ],
        },
        windowMs: 0,
      },
      {
        predicate: {
          kind: 'not',
          predicate: {
            kind: 'date',
            target: ACCEPT_TARGET,
            source: { kind: 'text' },
            formats: ['iso'],
            range: {
              kind: 'between',
              from: { kind: 'relative', days: 0 },
              to: people,
            },
          },
        },
        windowMs: 0,
      },
    ];
    for (const condition of onInputs) {
      expect(conditionForm(condition, targets)).toBeNull();
    }
  });

  it('lists the window, the join when there are clauses to join, then the fields of each clause', () => {
    const one = formOf(banner);
    expect(formRows(one).map((row) => row.field)).toEqual([
      'window',
      'check',
      'negate',
      'target',
      'state',
    ]);
    const attribute = formRows(formOf(mixed)).slice(0, 10);
    expect(attribute.map((row) => [row.field, row.clause])).toEqual([
      ['window', null],
      ['join', null],
      ['check', 0],
      ['negate', 0],
      ['target', 0],
      ['source', 0],
      ['attribute', 0],
      ['operator', 0],
      ['value', 0],
      ['case', 0],
    ]);
  });

  it('cycles a choice and resets an operator the new check does not have', () => {
    const clause = newClause(targets.length);
    const text = cycleClause(
      clause,
      { field: 'check', delta: 1 },
      targets.length,
    );
    expect(text).toMatchObject({ check: 'text', operator: 'contains' });
    const count = cycleClause(
      cycleClause(text, { field: 'check', delta: 1 }, targets.length),
      { field: 'check', delta: 1 },
      targets.length,
    );
    expect(count).toMatchObject({ check: 'count', operator: '<' });
    expect(
      cycleClause(clause, { field: 'target', delta: -1 }, targets.length),
    ).toMatchObject({
      target: '1',
    });
    expect(
      cycleClause(clause, { field: 'value', delta: 1 }, targets.length),
    ).toBe(clause);
  });

  it('reads relative and absolute days and names the clause that is wrong', () => {
    const date = withClause(formOf(banner), {
      check: 'date',
      operator: 'on-or-after',
      value: '+2',
      source: 'attribute',
      attribute: 'datetime',
      formats: 'iso',
    });
    expect(buildCondition(date)).toMatchObject({
      isValid: true,
      value: {
        predicate: {
          kind: 'date',
          source: { kind: 'attribute', name: 'datetime' },
          range: { kind: 'on-or-after', date: { kind: 'relative', days: 2 } },
          formats: ['iso'],
        },
      },
    });
    for (const [changes, message] of [
      [
        { value: 'soon' },
        'Condition 1: type a day as yyyy-MM-dd, today, +N or -N.',
      ],
      [
        { operator: 'between', value: '2026-12-31..2026-01-01' },
        'Condition 1: end the range on or after its start.',
      ],
      [
        { operator: 'between', value: '+3..today' },
        'Condition 1: end the range on or after its start.',
      ],
      [
        { operator: 'between', value: 'today..-2' },
        'Condition 1: end the range on or after its start.',
      ],
      [
        { attribute: '1bad' },
        'Condition 1: type an attribute name, such as datetime.',
      ],
    ] as const) {
      expect(buildCondition(withClause(date, changes))).toEqual({
        isValid: false,
        message,
      });
    }
  });

  it('accepts a range that ends where it starts or later, relative or not', () => {
    const between = (value: string) =>
      buildCondition(
        withClause(formOf(banner), {
          check: 'date',
          operator: 'between',
          value,
          source: 'text',
        }),
      ).isValid;
    expect(between('today..today')).toBe(true);
    expect(between('-1..+7')).toBe(true);
    expect(between('+2..+5')).toBe(true);
    expect(between('today..2099-01-01')).toBe(true);
  });

  it('reads a typed number the way the replay reads a page', () => {
    const count = withClause(formOf(banner), { check: 'count', operator: '>' });
    const read = (value: string) =>
      buildCondition(withClause(count, { value }));
    const number = (value: string) => {
      const built = read(value);
      if (!built.isValid || built.value.predicate.kind !== 'count') {
        return null;
      }
      const counted = built.value.predicate.value;
      return counted.kind === 'literal' ? counted.number : null;
    };
    expect(number('1 234,5')).toBe(1234.5);
    expect(number('1\u00a0234')).toBe(1234);
    expect(number('\u22123')).toBe(-3);
    expect(number('1,5')).toBe(1.5);
    expect(read('5 items').isValid).toBe(false);
    expect(read('1\t2').isValid).toBe(false);
  });

  it('refuses an unsafe pattern, a missing number, a missing target and a long window', () => {
    const form = formOf(banner);
    const cases = [
      [
        { check: 'url', operator: 'matches', value: '(a+)+' },
        'Condition 1: type a pattern of at most 200 characters that never repeats a repeating group.',
      ],
      [
        { check: 'count', operator: '>', value: '' },
        'Condition 1: type a number, such as 2 or 1.5.',
      ],
      [
        { target: '7' },
        'Condition 1: pick a target; no step on this tab has one.',
      ],
    ] as const;
    for (const [changes, message] of cases) {
      expect(buildCondition(withClause(form, changes))).toEqual({
        isValid: false,
        message,
      });
    }
    expect(buildCondition({ ...form, window: '61' })).toEqual({
      isValid: false,
      message: 'Type the window in seconds, for example 5 (0 to 60).',
    });
  });

  it('negates a clause and joins several with the chosen word', () => {
    const form = formOf(banner);
    const [clause = newClause(2)] = form.clauses;
    const joined: ConditionForm = {
      ...form,
      join: 'all',
      clauses: [clause, { ...clause, negate: 'yes', target: '1' }],
    };
    expect(buildCondition(joined)).toEqual({
      isValid: true,
      value: {
        predicate: {
          kind: 'all',
          predicates: [
            banner.predicate,
            {
              kind: 'not',
              predicate: { kind: 'element', target: slot, state: 'visible' },
            },
          ],
        },
        windowMs: 5000,
      },
    });
  });
});
