import { describe, expect, it } from 'vitest';

import { parseInputPairs } from '../../../src/cli/domain/parse-input-pairs.ts';

describe('src/cli/domain/parse-input-pairs.ts', () => {
  it('splits each pair at its first equals sign', () => {
    expect(parseInputPairs(['from=+3', 'q=a=b', 'note='])).toStrictEqual({
      kind: 'parsed',
      pairs: [
        { name: 'from', value: '+3' },
        { name: 'q', value: 'a=b' },
        { name: 'note', value: '' },
      ],
    });
    expect(parseInputPairs([])).toStrictEqual({ kind: 'parsed', pairs: [] });
  });

  it('refuses a pair without a name or an equals sign, never echoing it', () => {
    const rule = 'Write each --input as <name>=<value>.';
    expect(parseInputPairs(['4321'])).toStrictEqual({
      kind: 'invalid',
      message: rule,
    });
    expect(parseInputPairs(['=4321'])).toStrictEqual({
      kind: 'invalid',
      message: rule,
    });
  });

  it('refuses a name given twice', () => {
    expect(parseInputPairs(['people=2', 'people=3'])).toStrictEqual({
      kind: 'invalid',
      message: '--input names "people" twice.',
    });
  });
});
