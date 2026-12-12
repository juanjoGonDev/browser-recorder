import { describe, expect, it } from 'vitest';

import { withoutInputs } from '../../../src/script-library/application/without-inputs.ts';

describe('src/script-library/application/without-inputs.ts', () => {
  it('drops the inputs and keeps every other key of a document', () => {
    expect(
      withoutInputs({ name: 'a', inputs: [{ name: 'from' }], unknown: 1 }),
    ).toEqual({ name: 'a', unknown: 1 });
  });

  it('returns anything that is not an object as it is', () => {
    expect(withoutInputs(null)).toBeNull();
    expect(withoutInputs('text')).toBe('text');
  });
});
