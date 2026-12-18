import { describe, expect, it } from 'vitest';

import {
  buildPick,
  pickFormOf,
  pickRows,
  settlePick,
  type PickFirst,
} from '../../../src/tui/domain/pick-form.ts';
import type { ValuesForm } from '../../../src/tui/domain/values-form-types.ts';
import { pickFirst } from '../../support/workflow-steps.ts';

const SIMPLE: PickFirst = pickFirst(0, {
  where: { kind: 'element', state: 'enabled' },
});

function formOf(pick: PickFirst): ValuesForm {
  const form = pickFormOf(pick);
  if (form === null) throw new Error('not editable');
  return form;
}

function built(values: Record<string, string>, pick = SIMPLE) {
  return buildPick({ ...formOf(pick).values, ...values }, pick);
}

describe('src/tui/domain/pick-form.ts', () => {
  it('reads a pick-first into rows and builds it back unchanged', () => {
    const form = formOf(SIMPLE);
    expect(form.values).toMatchObject({
      locator: 'css',
      text: 'button.slot',
      check: 'element',
      state: 'enabled',
      action: 'click',
      window: '5',
      ifNone: 'fail',
    });
    expect(buildPick(form.values, SIMPLE)).toEqual({
      isValid: true,
      value: SIMPLE,
    });
    expect(pickRows(form.values).map((row) => row.id)).toEqual([
      'locator',
      'text',
      'check',
      'state',
      'action',
      'window',
      'ifNone',
    ]);
  });

  it('leaves a check that combines several conditions to the file', () => {
    expect(pickFormOf(pickFirst(0))).toBeNull();
  });

  it('changes the locator and describes the target by its new text', () => {
    const result = built({ locator: 'test-id', text: 'slot-1' });
    expect(result).toMatchObject({
      isValid: true,
      value: {
        target: {
          locator: { kind: 'test-id', testId: 'slot-1' },
          nth: null,
          description: 'slot-1',
        },
      },
    });
    const role = built({ locator: 'role', role: 'button', text: 'Book' });
    expect(role).toMatchObject({
      value: {
        target: { locator: { kind: 'role', role: 'button', name: 'Book' } },
      },
    });
    expect(built({ locator: 'label', text: 'Day' })).toMatchObject({
      value: { target: { locator: { kind: 'label', text: 'Day' } } },
    });
  });

  it('shows a role row only for a role locator and refuses empty text', () => {
    const roles = pickRows({ ...formOf(SIMPLE).values, locator: 'role' });
    expect(roles.map((row) => row.id)).toContain('role');
    expect(built({ text: '  ' })).toEqual({
      isValid: false,
      message: 'Selector: type a value.',
    });
  });

  it('refuses a locator text that is too long', () => {
    const result = built({ text: 'x'.repeat(5000) });
    expect(result.isValid).toBe(false);
    expect(result.isValid ? '' : result.message).toMatch(
      /^Selector: keep it to \d+ characters\.$/u,
    );
  });

  it('switches the check and keeps its operator valid for the new kind', () => {
    const form = {
      ...formOf(SIMPLE),
      values: { ...formOf(SIMPLE).values, check: 'text', operator: '' },
    };
    const settled = settlePick(form);
    expect(settled.values['operator']).toBe('contains');
    const kept = settlePick({
      ...settled,
      values: { ...settled.values, operator: 'equals' },
    });
    expect(kept.values['operator']).toBe('equals');
    expect(
      built({
        check: 'text',
        operator: 'contains',
        value: '{city}',
        source: 'text',
      }),
    ).toMatchObject({
      value: {
        where: { kind: 'text', value: { kind: 'input', name: 'city' } },
      },
    });
  });

  it('names the check when it is wrong', () => {
    expect(built({ check: 'text', operator: '' })).toEqual({
      isValid: false,
      message: 'Check: pick a value.',
    });
    expect(built({ window: 'x' })).toMatchObject({ isValid: false });
  });

  it('turns the action into a fill with text and keeps a bound value', () => {
    const typed = built({ action: 'fill', hasText: 'yes', fill: 'hello' });
    expect(typed).toMatchObject({
      value: { action: { kind: 'fill', value: 'hello' } },
    });
    const bound = pickFirst(0, {
      where: { kind: 'element', state: 'enabled' },
      action: { kind: 'fill', value: { kind: 'input', name: 'who' } },
    });
    expect(formOf(bound).values['hasText']).toBe('no');
    expect(built({ ifNone: 'skip' }, bound)).toMatchObject({
      value: {
        action: { kind: 'fill', value: { kind: 'input', name: 'who' } },
        ifNone: 'skip',
      },
    });
    expect(pickRows(formOf(bound).values).map((row) => row.id)).not.toContain(
      'fill',
    );
    expect(
      pickRows(
        formOf({ ...bound, action: { kind: 'fill', value: 'x' } }).values,
      ).map((row) => row.id),
    ).toContain('fill');
  });
});
