import { describe, expect, it } from 'vitest';

import { resolveInputs } from '../../../src/shared/domain/resolve-inputs.ts';
import { INPUT_CASES, INPUT_CASES_TODAY } from '../../support/input-cases.ts';

describe('src/shared/domain/resolve-inputs.ts', () => {
  it.each(INPUT_CASES)('resolves $title', (entry) => {
    expect(
      resolveInputs(entry.declarations, entry.supplied, INPUT_CASES_TODAY),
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
});
