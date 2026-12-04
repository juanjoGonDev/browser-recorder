import { describe, expect, it } from 'vitest';

import { reduceUrl } from '../../../src/shared/domain/reduce-url.ts';
import { URL_REDUCTION_CASES } from '../../support/url-reduction-cases.ts';

describe('src/shared/domain/reduce-url.ts', () => {
  it.each(URL_REDUCTION_CASES)('$title', ({ input, expected }) => {
    expect(reduceUrl(input)).toBe(expected);
  });

  it('never keeps a query token, fragment or password', () => {
    const reduced = reduceUrl('https://bob:hunter2@shop.test/a?k=v#frag');
    expect(reduced).toBe('https://shop.test/a');
    expect(reduced).not.toMatch(/hunter2|bob|k=v|frag/u);
  });
});
