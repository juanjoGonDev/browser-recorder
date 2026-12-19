import { describe, expect, it } from 'vitest';

import type { Condition } from '../../../src/shared/domain/condition.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import {
  clauseFields,
  cycleClause,
  newClause,
  optionsOf,
  type Clause,
} from '../../../src/tui/domain/condition-clauses.ts';
import {
  conditionForm,
  type ConditionForm,
} from '../../../src/tui/domain/condition-form.ts';
import { buildCondition } from '../../../src/tui/domain/editor-input.ts';
import { ACCEPT_TARGET } from '../../support/tui-fixtures.ts';

const SLOT: Target = {
  locator: { kind: 'css', selector: '.slot' },
  nth: null,
  framePath: [],
  description: 'Slot',
};
const TARGETS = [ACCEPT_TARGET, SLOT];
const INPUTS = ['book'];

function formOf(condition: Condition): ConditionForm {
  const form = conditionForm(condition, { targets: TARGETS, inputs: INPUTS });
  if (form === null) throw new Error('The form refused the condition.');
  return form;
}

function onlyClause(form: ConditionForm): Clause {
  const clause = form.clauses.at(0);
  if (clause === undefined) throw new Error('no clause');
  return clause;
}

function rebuilt(condition: Condition): Condition {
  const built = buildCondition(formOf(condition));
  if (!built.isValid) throw new Error(built.message);
  return built.value;
}

function withValue(form: ConditionForm, value: string): ConditionForm {
  return { ...form, clauses: [{ ...onlyClause(form), value }] };
}

const SLOT_DATE: Condition = {
  predicate: {
    kind: 'date',
    target: SLOT,
    source: { kind: 'text' },
    formats: ['iso'],
    range: { kind: 'on-or-after', date: { kind: 'input', name: 'from' } },
  },
  windowMs: 5000,
};

describe('src/tui/domain/condition-form.ts inputs', () => {
  it('shows an input in a value as {name} and builds it back unchanged', () => {
    expect(onlyClause(formOf(SLOT_DATE)).value).toBe('{from}');
    expect(rebuilt(SLOT_DATE)).toEqual(SLOT_DATE);
    const between: Condition = {
      predicate: {
        kind: 'date',
        target: SLOT,
        source: { kind: 'text' },
        formats: ['iso'],
        range: {
          kind: 'between',
          from: { kind: 'input', name: 'from' },
          to: { kind: 'relative', days: 7 },
        },
      },
      windowMs: 0,
    };
    expect(onlyClause(formOf(between)).value).toBe('{from}..+7');
    expect(rebuilt(between)).toEqual(between);
  });

  it('reads {name} in text and number values, and a literal with braces stays a literal', () => {
    const url: Condition = {
      predicate: {
        kind: 'url',
        operator: 'contains',
        value: { kind: 'input', name: 'city' },
        isCaseSensitive: false,
      },
      windowMs: 0,
    };
    expect(rebuilt(url)).toEqual(url);
    const count: Condition = {
      predicate: {
        kind: 'count',
        target: SLOT,
        comparison: '>=',
        value: { kind: 'input', name: 'people' },
      },
      windowMs: 0,
    };
    expect(rebuilt(count)).toEqual(count);
    const literal = withValue(formOf(url), '{ not a name }');
    expect(buildCondition(literal)).toMatchObject({
      isValid: true,
      value: {
        predicate: { value: { kind: 'literal', text: '{ not a name }' } },
      },
    });
  });

  it('refuses an unfinished day or number reference with the clause number', () => {
    const bad = withValue(formOf(SLOT_DATE), '{from');
    expect(buildCondition(bad)).toEqual({
      isValid: false,
      message: 'Condition 1: type a day as yyyy-MM-dd, today, +N or -N.',
    });
  });

  it('tests a boolean input and offers only declared ones', () => {
    const condition: Condition = {
      predicate: { kind: 'input-is-true', name: 'book' },
      windowMs: 0,
    };
    const form = formOf(condition);
    expect(onlyClause(form)).toMatchObject({
      check: 'input-is-true',
      input: 'book',
    });
    expect(clauseFields(onlyClause(form))).toEqual([
      'check',
      'negate',
      'input',
    ]);
    expect(rebuilt(condition)).toEqual(condition);
    const none = buildCondition({ ...form, inputs: [] });
    expect(none).toMatchObject({ isValid: false });
    const scope = { targetCount: 2, booleans: INPUTS };
    expect(optionsOf('input', onlyClause(form), scope)).toEqual(INPUTS);
  });

  it('keeps a negated input test negated', () => {
    const condition: Condition = {
      predicate: {
        kind: 'not',
        predicate: { kind: 'input-is-true', name: 'book' },
      },
      windowMs: 0,
    };
    expect(rebuilt(condition)).toEqual(condition);
  });

  it('checks some candidate of a target and keeps its limit', () => {
    const condition: Condition = {
      predicate: {
        kind: 'some',
        target: SLOT,
        where: {
          kind: 'date',
          source: { kind: 'text' },
          formats: ['iso'],
          range: { kind: 'on-or-after', date: { kind: 'input', name: 'from' } },
        },
        maxCandidates: 40,
      },
      windowMs: 5000,
    };
    const form = formOf(condition);
    expect(onlyClause(form)).toMatchObject({
      check: 'some',
      where: 'date',
      limit: '40',
      value: '{from}',
    });
    expect(clauseFields(onlyClause(form))).toEqual([
      'check',
      'negate',
      'target',
      'where',
      'source',
      'operator',
      'value',
      'formats',
    ]);
    expect(rebuilt(condition)).toEqual(condition);
  });

  it('leaves a some whose candidate check is a group to the file', () => {
    const nested: Condition = {
      predicate: {
        kind: 'some',
        target: SLOT,
        where: {
          kind: 'not',
          predicate: { kind: 'element', state: 'visible' },
        },
        maxCandidates: 10,
      },
      windowMs: 0,
    };
    expect(conditionForm(nested, { targets: TARGETS, inputs: [] })).toBeNull();
  });

  it('cycles the candidate kind and resets an operator it does not have', () => {
    const scope = { targetCount: 2, booleans: [] };
    const some = {
      ...newClause(2),
      check: 'some',
      where: 'text',
      operator: 'contains',
    };
    const next = cycleClause(some, { field: 'where', delta: 1 }, scope);
    expect(next).toMatchObject({ where: 'number', operator: '<' });
  });
});
