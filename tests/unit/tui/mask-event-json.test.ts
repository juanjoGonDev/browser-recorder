import { describe, expect, it } from 'vitest';

import { maskEventJson } from '../../../src/tui/render/mask-event-json.ts';

describe('src/tui/render/mask-event-json.ts', () => {
  it('leaves text without sensitive value keys unchanged', () => {
    const source = '{"kind":"reload","offsetMs":0}';

    expect(maskEventJson(source)).toBe(source);
  });

  it('masks completed strings for every value-bearing key', () => {
    const source =
      '{"value":"plain","promptText": "copy","defaultValue":"default"}';

    expect(maskEventJson(source)).toBe(
      '{"value":"*****","promptText": "****","defaultValue":"*******"}',
    );
  });

  it('keeps scanning after a non-string value and a missing value', () => {
    expect(maskEventJson('{"value":null,"promptText":"secret"}')).toBe(
      '{"value":null,"promptText":"******"}',
    );
    expect(maskEventJson('{"value":')).toBe('{"value":');
  });

  it('masks escaped quotes and backslashes without ending early', () => {
    const source = JSON.stringify({ value: 'a"\\b' });
    const encodedValue = JSON.stringify('a"\\b').slice(1, -1);

    expect(maskEventJson(source)).toBe(
      `{"value":"${'*'.repeat(encodedValue.length)}"}`,
    );
  });
});
