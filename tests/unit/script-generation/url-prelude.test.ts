import { describe, expect, it } from 'vitest';

import { loadUrlPrelude } from '../../support/load-url-prelude.ts';
import { URL_REDUCTION_CASES } from '../../support/url-reduction-cases.ts';

const reduceUrl = loadUrlPrelude();

describe('src/script-generation/domain/url-prelude.ts', () => {
  it.each(URL_REDUCTION_CASES)(
    'reduces like the parent: $title',
    ({ input, expected }) => {
      expect(reduceUrl(input)).toBe(expected);
    },
  );

  it('keeps no secret of a url that carries many', () => {
    const reduced = reduceUrl('https://bob:hunter2@h.test/p?k=v#frag');
    expect(reduced).toBe('https://h.test/p');
  });
});
