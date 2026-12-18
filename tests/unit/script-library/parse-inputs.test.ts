import { describe, expect, it } from 'vitest';

import { parseInputs } from '../../../src/script-library/domain/parse-inputs.ts';
import { RecordingFormatError } from '../../../src/shared/domain/recording-format-error.ts';
import { MAX_INPUTS } from '../../../src/shared/domain/recording-inputs.ts';

const FROM = {
  name: 'from',
  type: 'date',
  description: 'First day to look for a slot',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
  min: { kind: 'relative', days: 0 },
};
const PIN = {
  name: 'pin',
  type: 'string',
  isRequired: true,
  isSensitive: true,
};
const SERVICE = {
  name: 'service',
  type: 'string',
  isRequired: false,
  default: 'Check-up',
  options: ['Check-up', 'Cleaning'],
};
const PEOPLE = {
  name: 'people',
  type: 'number',
  isRequired: false,
  default: 1,
  min: 1,
  max: 8,
  isInteger: true,
};
const BOOK = {
  name: 'book',
  type: 'boolean',
  isRequired: false,
  default: false,
};

/** The field a refused list names. */
function refusedField(inputs: unknown): string {
  try {
    parseInputs(inputs);
  } catch (error) {
    if (error instanceof RecordingFormatError) return error.field;
    throw error;
  }
  return 'accepted';
}

function oneInput(fields: Record<string, unknown>): string {
  return refusedField([fields]);
}

describe('parseInputs', () => {
  it('reads no inputs when the field is absent', () => {
    expect(parseInputs(undefined)).toEqual([]);
  });

  it('reads every type with its bounds', () => {
    const inputs = [FROM, PIN, SERVICE, PEOPLE, BOOK];
    expect(parseInputs(inputs)).toEqual(inputs);
  });

  it('keeps a message that names the field and what it must be', () => {
    expect(() => parseInputs([{ ...PIN, name: 'Pin' }])).toThrow(
      /^Invalid recording: inputs\[0\]\.name must be a name like/u,
    );
  });

  it('refuses a list that is not a list or is too long', () => {
    expect(refusedField({})).toBe('inputs');
    const many = Array.from({ length: MAX_INPUTS + 1 }, (_each, index) => ({
      ...BOOK,
      name: `b${String(index)}`,
    }));
    expect(refusedField(many)).toBe('inputs');
    expect(refusedField(many.slice(0, MAX_INPUTS))).toBe('accepted');
  });

  it('refuses a bad or repeated name and an unknown type', () => {
    expect(oneInput({ ...BOOK, name: '1st' })).toBe('inputs[0].name');
    expect(refusedField([BOOK, { ...PEOPLE, name: 'book' }])).toBe(
      'inputs[1].name',
    );
    expect(oneInput({ ...BOOK, type: 'list' })).toBe('inputs[0].type');
  });

  it('refuses a required input with a default and an optional one without', () => {
    expect(oneInput({ ...BOOK, isRequired: true })).toBe('inputs[0].default');
    expect(oneInput({ ...PIN, isSensitive: false, isRequired: false })).toBe(
      'inputs[0].default',
    );
  });

  it('refuses a default of another type', () => {
    expect(oneInput({ ...BOOK, default: 'no' })).toBe('inputs[0].default');
    expect(oneInput({ ...PEOPLE, default: '2' })).toBe('inputs[0].default');
    expect(oneInput({ ...FROM, default: '2027-01-01' })).toBe(
      'inputs[0].default',
    );
  });

  it('refuses a long description and an unknown field', () => {
    expect(oneInput({ ...BOOK, description: 'd'.repeat(201) })).toBe(
      'inputs[0].description',
    );
    expect(oneInput({ ...BOOK, max: 3 })).toBe('inputs[0].max');
    expect(oneInput({ ...SERVICE, pattern: '^a' })).toBe('inputs[0].pattern');
  });

  describe('sensitive inputs', () => {
    it('must be required', () => {
      expect(
        oneInput({ ...SERVICE, options: undefined, isSensitive: true }),
      ).toBe('inputs[0].isRequired');
    });

    it('never offer options', () => {
      expect(oneInput({ ...PIN, options: ['1234'] })).toBe('inputs[0].options');
    });
  });

  describe('bounds', () => {
    it('keep string lengths in order and under the limit', () => {
      expect(oneInput({ ...PIN, maxLength: 2001 })).toBe('inputs[0].maxLength');
      expect(oneInput({ ...PIN, minLength: 5, maxLength: 4 })).toBe(
        'inputs[0].maxLength',
      );
      expect(oneInput({ ...PIN, minLength: 4, maxLength: 4 })).toBe('accepted');
    });

    it('hold a string default inside its options and lengths', () => {
      expect(oneInput({ ...SERVICE, default: 'Filling' })).toBe(
        'inputs[0].default',
      );
      expect(oneInput({ ...SERVICE, options: undefined, minLength: 9 })).toBe(
        'inputs[0].default',
      );
      expect(oneInput({ ...SERVICE, options: [] })).toBe('inputs[0].options');
    });

    it('keep numbers finite and in order', () => {
      expect(oneInput({ ...PEOPLE, min: 9 })).toBe('inputs[0].max');
      expect(oneInput({ ...PEOPLE, default: 9 })).toBe('inputs[0].default');
      expect(oneInput({ ...PEOPLE, default: 1.5 })).toBe('inputs[0].default');
      expect(oneInput({ ...PEOPLE, isInteger: false, default: 1.5 })).toBe(
        'accepted',
      );
    });

    it('compare dates only when no clock is needed', () => {
      const absolute = (date: string) => ({ kind: 'absolute', date });
      expect(
        oneInput({
          ...FROM,
          default: absolute('2027-01-10'),
          min: absolute('2027-01-01'),
          max: absolute('2026-12-31'),
        }),
      ).toBe('inputs[0].max');
      expect(
        oneInput({ ...FROM, default: { kind: 'relative', days: -1 } }),
      ).toBe('inputs[0].default');
      expect(oneInput({ ...FROM, default: absolute('2020-01-01') })).toBe(
        'accepted',
      );
      expect(oneInput({ ...FROM, min: { kind: 'relative', days: 4000 } })).toBe(
        'inputs[0].min.days',
      );
    });
  });
});
