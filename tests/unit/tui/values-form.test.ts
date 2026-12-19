import { describe, expect, it } from 'vitest';

import {
  cycleChoice,
  focusOn,
  isTyping,
  moveFocus,
  setValue,
  startForm,
  typeInto,
  valueOf,
} from '../../../src/tui/domain/values-form.ts';
import type {
  FieldSpec,
  RowsOf,
} from '../../../src/tui/domain/values-form-types.ts';

const ROWS: readonly FieldSpec[] = [
  { id: 'name', label: 'Name', kind: 'text' },
  { id: 'kind', label: 'Kind', kind: 'choice', options: ['a', 'b', 'c'] },
  { id: 'pin', label: 'Pin', kind: 'secret' },
];
const rowsOf: RowsOf = () => ROWS;

describe('src/tui/domain/values-form.ts', () => {
  it('moves the focus around the rows and puts the caret at the end', () => {
    const start = startForm({ name: 'abc', kind: 'a', pin: '' });
    const down = moveFocus(start, rowsOf, 1);
    expect(down.focus).toBe(1);
    const wrapped = moveFocus(down, rowsOf, -2);
    expect(wrapped).toMatchObject({ focus: 2, caret: 0 });
    expect(moveFocus(start, rowsOf, -1).focus).toBe(2);
    expect(moveFocus(wrapped, rowsOf, 1)).toMatchObject({ focus: 0, caret: 3 });
  });

  it('knows which rows take typed text', () => {
    const start = startForm({});
    expect(isTyping(start, rowsOf)).toBe(true);
    expect(isTyping(moveFocus(start, rowsOf, 1), rowsOf)).toBe(false);
    expect(isTyping(moveFocus(start, rowsOf, 2), rowsOf)).toBe(true);
  });

  it('types into the focused text row and ignores a choice', () => {
    const start = startForm({ name: 'ab', kind: 'a' });
    const typed = typeInto({ ...start, caret: 2 }, rowsOf, {
      kind: 'insert',
      text: 'c',
    });
    expect(valueOf(typed, 'name')).toBe('abc');
    expect(typed.caret).toBe(3);
    const onChoice = moveFocus(start, rowsOf, 1);
    expect(typeInto(onChoice, rowsOf, { kind: 'insert', text: 'x' })).toBe(
      onChoice,
    );
  });

  it('cycles a choice both ways, wrapping, and starts at the first option', () => {
    const onChoice = moveFocus(startForm({ kind: 'c' }), rowsOf, 1);
    expect(valueOf(cycleChoice(onChoice, rowsOf, 1), 'kind')).toBe('a');
    expect(valueOf(cycleChoice(onChoice, rowsOf, -1), 'kind')).toBe('b');
    const unset = moveFocus(startForm({}), rowsOf, 1);
    expect(valueOf(cycleChoice(unset, rowsOf, 1), 'kind')).toBe('a');
    expect(cycleChoice(startForm({}), rowsOf, 1)).toEqual(startForm({}));
  });

  it('focuses a row by id and sets a value without moving', () => {
    const start = startForm({ pin: '12' });
    expect(focusOn(start, rowsOf, 'pin')).toMatchObject({ focus: 2, caret: 2 });
    expect(focusOn(start, rowsOf, 'missing')).toBe(start);
    expect(setValue(start, 'name', 'x').focus).toBe(0);
  });

  it('clamps the focus when a choice removes rows', () => {
    const shrinking: RowsOf = (values) =>
      values['short'] === 'yes' ? ROWS.slice(0, 1) : ROWS;
    const form = { ...startForm({ short: 'yes' }), focus: 2 };
    expect(isTyping(form, shrinking)).toBe(true);
    expect(moveFocus(form, shrinking, 1).focus).toBe(0);
  });
});
