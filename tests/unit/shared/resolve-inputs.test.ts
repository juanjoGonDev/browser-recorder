import { describe, expect, it } from 'vitest';

import {
  MAX_INPUTS_JSON_BYTES,
  MAX_STRING_INPUT_LENGTH,
} from '../../../src/shared/domain/recording-inputs.ts';
import { resolveInputs } from '../../../src/shared/domain/resolve-inputs.ts';
import { INPUT_CASES, INPUT_CASES_TODAY } from '../../support/input-cases.ts';

describe('src/shared/domain/resolve-inputs.ts', () => {
  it.each(INPUT_CASES)('resolves $title', (entry) => {
    expect(
      resolveInputs(
        entry.declarations,
        entry.supplied,
        entry.today ?? INPUT_CASES_TODAY,
      ),
    ).toEqual(entry.expected);
  });

  it('reads relative defaults and bounds against the day it is given', () => {
    const declarations = [
      {
        name: 'from',
        type: 'date',
        isRequired: false,
        default: { kind: 'relative', days: 1 },
      },
    ] as const;
    expect(resolveInputs(declarations, {}, '2028-02-28')).toEqual({
      kind: 'resolved',
      values: { from: '2028-02-29' },
    });
  });

  it('refuses resolved inputs that would not fit the environment of a run', () => {
    const declarations = Array.from({ length: 10 }, (_, index) => ({
      name: `note${String(index)}`,
      type: 'string' as const,
      isRequired: false,
      default: 'x'.repeat(MAX_STRING_INPUT_LENGTH),
    }));
    const result = resolveInputs(declarations, {}, '2027-01-14');
    expect(result).toStrictEqual({
      kind: 'invalid',
      issues: [
        {
          name: 'inputs',
          message: `The inputs hold more than ${String(MAX_INPUTS_JSON_BYTES)} bytes once resolved; shorten the values.`,
        },
      ],
    });
    expect(MAX_INPUTS_JSON_BYTES).toBe(16_384);
  });

  it('counts bytes, not characters, against the limit', () => {
    const declarations = Array.from({ length: 5 }, (_, index) => ({
      name: `note${String(index)}`,
      type: 'string' as const,
      isRequired: false,
      default: '\u00e9'.repeat(MAX_STRING_INPUT_LENGTH),
    }));
    expect(resolveInputs(declarations, {}, '2027-01-14').kind).toBe('invalid');
    expect(resolveInputs(declarations.slice(0, 3), {}, '2027-01-14').kind).toBe(
      'resolved',
    );
  });
});
