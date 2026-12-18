import { describe, expect, it } from 'vitest';

import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import {
  defaultText,
  inputFacts,
  inputSummary,
} from '../../../src/tui/domain/describe-input.ts';

const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
  min: { kind: 'relative', days: 0 },
};
const PEOPLE: InputDeclaration = {
  name: 'people',
  type: 'number',
  isRequired: false,
  default: 2,
  min: 1,
  max: 8,
  isInteger: true,
};
const PIN: InputDeclaration = {
  name: 'pin',
  type: 'string',
  isRequired: true,
  isSensitive: true,
  minLength: 4,
};
const ROOM: InputDeclaration = {
  name: 'room',
  type: 'string',
  isRequired: false,
  default: 'a',
  options: ['a', 'b'],
};
const FLAG: InputDeclaration = {
  name: 'flag',
  type: 'boolean',
  isRequired: false,
  default: false,
};

describe('src/tui/domain/describe-input.ts', () => {
  it.each([
    [FROM, '+1'],
    [
      { ...FROM, default: { kind: 'absolute', date: '2027-01-15' } },
      '2027-01-15',
    ],
    [{ ...FROM, default: { kind: 'relative', days: 0 } }, 'today'],
    [{ ...FROM, default: { kind: 'relative', days: -3 } }, '-3'],
    [PEOPLE, '2'],
    [ROOM, 'a'],
    [FLAG, 'false'],
    [PIN, ''],
  ] satisfies [InputDeclaration, string][])(
    'writes the default of %j as %s',
    (input, text) => {
      expect(defaultText(input)).toBe(text);
    },
  );

  it('lists what bounds each type', () => {
    expect(inputFacts(FROM)).toEqual(['default +1', 'min today']);
    expect(inputFacts(PEOPLE)).toEqual([
      'default 2',
      'min 1',
      'max 8',
      'whole',
    ]);
    expect(inputFacts(PIN)).toEqual(['required', 'sensitive', 'min 4 chars']);
    expect(inputFacts(ROOM)).toEqual(['default a', 'one of a, b']);
    expect(inputFacts(FLAG)).toEqual(['default false']);
  });

  it('summarizes an input for a list on one line', () => {
    expect(inputSummary(FROM)).toBe('from  date  default +1 · min today');
    expect(inputSummary(PIN)).toBe(
      'pin  string  required · sensitive · min 4 chars',
    );
  });
});
