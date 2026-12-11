import { describe, expect, it } from 'vitest';

import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import {
  blankInputForm,
  buildInput,
  inputFormOf,
  inputRows,
} from '../../../src/tui/domain/input-form.ts';
import type { ValuesForm } from '../../../src/tui/domain/values-form-types.ts';

const DECLARATIONS: readonly InputDeclaration[] = [
  {
    name: 'from',
    type: 'date',
    description: 'First day',
    isRequired: false,
    default: { kind: 'relative', days: 1 },
    min: { kind: 'relative', days: 0 },
    max: { kind: 'absolute', date: '2030-12-31' },
  },
  {
    name: 'people',
    type: 'number',
    isRequired: false,
    default: 2,
    min: 1,
    max: 8,
    isInteger: true,
  },
  { name: 'vip', type: 'boolean', isRequired: false, default: true },
  { name: 'secret', type: 'boolean', isRequired: true },
  {
    name: 'room',
    type: 'string',
    isRequired: false,
    default: 'a',
    options: ['a', 'b c'],
    minLength: 1,
    maxLength: 5,
  },
  { name: 'pin', type: 'string', isRequired: true, isSensitive: true },
];

function ids(values: ValuesForm['values']): string[] {
  return inputRows(values).map((row) => row.id);
}

function withValues(
  form: ValuesForm,
  values: Record<string, string>,
): ValuesForm['values'] {
  return { ...form.values, ...values };
}

function built(values: ValuesForm['values']) {
  const result = buildInput(values);
  if (!result.isValid) throw new Error(result.message);
  return result.value;
}

function message(values: ValuesForm['values']): string {
  const result = buildInput(values);
  if (result.isValid) throw new Error('The form was accepted.');
  return result.message;
}

describe('src/tui/domain/input-form.ts', () => {
  it.each(DECLARATIONS)('reads %j back unchanged', (declaration) => {
    expect(built(inputFormOf(declaration).values)).toEqual(declaration);
  });

  it('starts blank as a required text input', () => {
    const { values } = blankInputForm();
    expect(ids(values)).toEqual([
      'name',
      'type',
      'isSensitive',
      'required',
      'minLength',
      'maxLength',
      'options',
      'description',
    ]);
    expect(message(values)).toBe(
      'Name: a lowercase letter, then up to 31 letters, digits or _.',
    );
  });

  it('adapts its rows to the type, to required and to sensitive', () => {
    const form = blankInputForm();
    expect(ids(withValues(form, { type: 'date', required: 'no' }))).toEqual([
      'name',
      'type',
      'required',
      'default',
      'min',
      'max',
      'description',
    ]);
    expect(ids(withValues(form, { type: 'number', required: 'yes' }))).toEqual([
      'name',
      'type',
      'required',
      'min',
      'max',
      'isInteger',
      'description',
    ]);
    expect(ids(withValues(form, { type: 'boolean', required: 'no' }))).toEqual([
      'name',
      'type',
      'required',
      'default',
      'description',
    ]);
    expect(
      ids(withValues(form, { isSensitive: 'yes', required: 'no' })),
    ).toEqual([
      'name',
      'type',
      'isSensitive',
      'minLength',
      'maxLength',
      'description',
    ]);
  });

  it('makes a sensitive text input required and drops its options and default', () => {
    const form = blankInputForm();
    const values = withValues(form, {
      name: 'pin',
      isSensitive: 'yes',
      required: 'no',
      default: 'x',
      options: 'a,b',
    });
    expect(built(values)).toEqual({
      name: 'pin',
      type: 'string',
      isRequired: true,
      isSensitive: true,
    });
  });

  it('offers its choices for the type and the yes or no rows', () => {
    const rows = inputRows(blankInputForm().values);
    expect(rows.find((row) => row.id === 'type')?.options).toEqual([
      'string',
      'number',
      'boolean',
      'date',
    ]);
    expect(rows.find((row) => row.id === 'required')?.options).toEqual([
      'yes',
      'no',
    ]);
  });

  it.each([
    [{ name: 'From' }, /^Name: /u],
    [{ name: 'x', type: 'number', required: 'no', default: '' }, /^Default: /u],
    [
      { name: 'x', type: 'number', required: 'no', default: 'a' },
      /^Default: /u,
    ],
    [{ name: 'x', type: 'number', min: 'a' }, /^Min: /u],
    [
      { name: 'x', type: 'date', required: 'no', default: 'soon' },
      /^Default: /u,
    ],
    [{ name: 'x', type: 'date', max: '2030-02-30' }, /^Max: /u],
    [{ name: 'x', minLength: '-1' }, /^Min length: /u],
    [{ name: 'x', maxLength: '1.5' }, /^Max length: /u],
    [{ name: 'x', options: 'a, a' }, /^Options: /u],
    [{ name: 'x', description: 'd'.repeat(201) }, /^Description: /u],
  ])('refuses %j with a message for the field', (values, pattern) => {
    expect(message(withValues(blankInputForm(), values))).toMatch(pattern);
  });

  it('keeps the options as typed, trimmed, and the default one of them', () => {
    const values = withValues(blankInputForm(), {
      name: 'room',
      required: 'no',
      default: 'b',
      options: ' a ,b',
    });
    expect(built(values)).toMatchObject({ options: ['a', 'b'], default: 'b' });
  });
});
