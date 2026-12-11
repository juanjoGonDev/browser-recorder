import { describe, expect, it } from 'vitest';

import {
  cleanLogText,
  cleanLogUrl,
} from '../../../src/replay-run-log/domain/clean-log-text.ts';
import { MAX_URL_LENGTH } from '../../../src/replay-run-log/domain/redact-url.ts';
import {
  collectTypedValues,
  createValueRedactor,
  type ValueRedactor,
} from '../../../src/replay-run-log/domain/redact-values.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';

const TARGET = {
  locator: { kind: 'label', text: 'Field' },
  nth: null,
  framePath: [],
  description: 'Field',
} as const;

const NOTHING_TYPED = createValueRedactor([]);

function typed(...values: string[]): ValueRedactor {
  const events: RecordingEvent[] = values.map((value) => ({
    offsetMs: 0,
    pageId: 'page1',
    kind: 'fill',
    target: TARGET,
    value,
    isSensitive: false,
  }));
  return createValueRedactor(collectTypedValues(events));
}

describe('src/replay-run-log/domain/clean-log-text.ts', () => {
  it('reduces a URL whose scheme and host a typed value covers', () => {
    const text = 'callback https://site.test/cb?code=SECRET#frag';
    const cleaned = cleanLogText(text, typed('https://site.test'));
    expect(cleaned).toBe('callback [url]');
  });

  it('drops credentials when a typed value equals the scheme', () => {
    const text = 'x https://user:pw@site.test/cb?code=SECRET';
    expect(cleanLogText(text, typed('https'))).toBe('x [url]');
  });

  it('keeps blanking a typed value that holds a scheme separator', () => {
    expect(
      cleanLogText('fill failed for MyPass://word', typed('MyPass://word')),
    ).toBe('fill failed for [redacted]');
  });

  it('reduces a plain URL when no typed value touches it', () => {
    expect(
      cleanLogText('see http://shop.test/a?k=v#f', typed('unrelated')),
    ).toBe('see http://shop.test/a');
  });

  it('blanks the browser path encoding of a typed value', () => {
    const url = 'https://shop.test/search/C++%20tutorial';
    expect(cleanLogText(url, typed('C++ tutorial'))).toBe(
      'https://shop.test/search/[redacted]',
    );
  });

  it('blanks a typed value whose path encoding keeps the at sign', () => {
    const url = new URL('https://shop.test/u/john doe@x.com').href;
    expect(cleanLogText(url, typed('john doe@x.com'))).toBe(
      'https://shop.test/u/[redacted]',
    );
  });

  it('blanks only the host label a typed value equals', () => {
    expect(cleanLogText('https://mail.example.test/inbox', typed('mail'))).toBe(
      'https://[redacted].example.test/inbox',
    );
    expect(cleanLogText('https://shop.test/search/x?q=1', typed('shop'))).toBe(
      'https://[redacted].test/search/x',
    );
  });

  it('survives a typed value with a lone surrogate', () => {
    expect(cleanLogText('typed abc\uD83D here', typed('abc\uD83D'))).toBe(
      'typed [redacted] here',
    );
  });

  it('keeps no query or fragment after an apostrophe in the path', () => {
    const line =
      "page.goto: net::ERR_UNSAFE_PORT at http://127.0.0.1:9/wiki/Ender's_Game?session=SECRET#frag";
    expect(cleanLogText(line, NOTHING_TYPED)).toBe(
      "page.goto: net::ERR_UNSAFE_PORT at http://127.0.0.1:9/wiki/Ender's_Game",
    );
  });

  it('keeps no credentials, query or fragment after an apostrophe in the password', () => {
    const cleaned = cleanLogText(
      "https://user:pa'ss@site.test/cb?code=SECRET#frag",
      NOTHING_TYPED,
    );
    expect(cleaned).toBe('https://site.test/cb');
  });

  it('keeps no query after a backtick in the query', () => {
    expect(
      cleanLogText('go https://site.test/cb?a=1`b=SECRET#frag', NOTHING_TYPED),
    ).toBe('go https://site.test/cb');
  });

  it('turns a URL nested in the path of another into a marker', () => {
    const cleaned = cleanLogText(
      'at https://a.test/r/https://user:pw@b.test/x?k=SECRET',
      NOTHING_TYPED,
    );
    expect(cleaned).toBe('at https://a.test/r/[url]');
  });

  it('leaves the quotes and brackets that wrap a URL outside of it', () => {
    expect(
      cleanLogText("see 'https://site.test/x?y=1' now", NOTHING_TYPED),
    ).toBe("see 'https://site.test/x' now");
    expect(
      cleanLogText('see `https://site.test/x?y=1` now', NOTHING_TYPED),
    ).toBe('see `https://site.test/x` now');
    expect(
      cleanLogText('(see https://site.test/x?y=1), then', NOTHING_TYPED),
    ).toBe('(see https://site.test/x), then');
    expect(cleanLogText('"https://site.test/x?y=1"', NOTHING_TYPED)).toBe(
      '"https://site.test/x"',
    );
  });

  it('keeps no query after a double quote inside a host', () => {
    expect(
      cleanLogText(
        'navigated to "https://xn---"v,ww-h2e.shop.test/p?q=t2urx"',
        NOTHING_TYPED,
      ),
    ).toBe('navigated to "https://xn---"v,ww-h2e.shop.test/p"');
    expect(
      cleanLogText('GET https://a",b.test/p?q=t2urx 500', NOTHING_TYPED),
    ).toBe('GET https://a",b.test/p 500');
  });

  it('keeps a balanced parenthesis that is part of the path', () => {
    expect(cleanLogText('https://wiki.test/a_(b)?q=1', NOTHING_TYPED)).toBe(
      'https://wiki.test/a_(b)',
    );
  });

  it.each([
    'https://site.test/a)/b?token=SECRET#fragX',
    'https://site.test/cb?note=a)b&token=SECRET#fragX',
    'https://user:pw)12@site.test/x?q=SECRET#fragX',
    'https://site.test/x(y)?q=SECRET)#fragX',
    'https://site.test/x?q=SECRET))#fragX',
  ])('drops query, fragment and credentials of %s', (url) => {
    const cleaned = cleanLogText(`at ${url}`, NOTHING_TYPED);
    expect(cleaned).not.toMatch(/SECRET|pw|fragX/u);
    expect(cleaned.startsWith('at https://site.test/')).toBe(true);
  });

  it('keeps the closing parenthesis of a prose wrapper outside', () => {
    expect(
      cleanLogText('(see https://site.test/x?q=SECRET)', NOTHING_TYPED),
    ).toBe('(see https://site.test/x)');
    expect(
      cleanLogText('(see https://site.test/x?q=SECRET).', NOTHING_TYPED),
    ).toBe('(see https://site.test/x).');
  });

  it('leaves no marker of any URL with parentheses in every component', () => {
    const pieces = ['a', ')', '(', 'b)', '(c', '()', '))'];
    let seed = 12345;
    const pick = (): string => {
      seed = (seed * 1103515245 + 12345) % 2147483648;
      return pieces[seed % pieces.length] ?? 'a';
    };
    for (let round = 0; round < 300; round += 1) {
      const url = `https://us${pick()}er:pw${pick()}@site.test/${pick()}x${pick()}?q=SECRET${pick()}&r=${pick()}#fragX${pick()}`;
      for (const text of [url, `(see ${url})`, `see ${url}, then`]) {
        const cleaned = cleanLogText(text, NOTHING_TYPED);
        expect(cleaned, text).not.toMatch(/SECRET|pw|fragX/u);
      }
    }
  });
});

describe('src/replay-run-log/domain/clean-log-text.ts cleanLogUrl', () => {
  it('reduces a field that holds one URL from its original text', () => {
    expect(
      cleanLogUrl(
        'https://user:pw@shop.test/cart?token=abc#frag',
        NOTHING_TYPED,
      ),
    ).toBe('https://shop.test/cart');
    expect(cleanLogUrl('data:text/html,<p>x</p>', NOTHING_TYPED)).toBe('data:');
  });

  it('blanks the piece a value shares a run with and turns text that is no URL into a marker', () => {
    expect(
      cleanLogUrl('https://app.test/reset/MyPass#2024', typed('MyPass#2024')),
    ).toBe('https://app.test/reset/[redacted]');
    expect(cleanLogUrl('not a URL', NOTHING_TYPED)).toBe('[url]');
  });

  it('keeps an empty field empty', () => {
    expect(cleanLogUrl('', typed('anything'))).toBe('');
  });
});

describe('src/replay-run-log/domain/clean-log-text.ts nested URLs in any scheme', () => {
  it('turns an about URL nested in a web URL into a marker', () => {
    expect(
      cleanLogText(
        'x https://a.test/about://h/https://user:pw@inner.test/x?q=1 y',
        NOTHING_TYPED,
      ),
    ).toBe('x https://a.test/[url] y');
    expect(
      cleanLogUrl(
        'https://a.test/about://h/https://user:pw@inner.test/x?q=1',
        NOTHING_TYPED,
      ),
    ).toBe('https://a.test/[url]');
  });

  it('turns a web URL nested in an about URL into a marker', () => {
    expect(
      cleanLogText(
        'x about://h/https://user:pw@inner.test/x?q=1',
        NOTHING_TYPED,
      ),
    ).toBe('x about:/[url]');
    expect(
      cleanLogUrl('about:https://user:pw@inner.test/x?q=1#f', NOTHING_TYPED),
    ).toBe('about:[url]');
  });
});

describe('src/replay-run-log/domain/clean-log-text.ts marker characters', () => {
  it('never reads a private-use character of the text as a marker', () => {
    expect(cleanLogText('a  b  c', NOTHING_TYPED)).toBe('a � b � c');
  });

  it('never assembles a typed value out of a marker character in the text', () => {
    const cleaned = cleanLogText('id xyzw end', typed('xy[redacted]zw'));
    expect(cleaned).toBe('id xy�zw end');
  });
});

describe('src/replay-run-log/domain/clean-log-text.ts URL length cap', () => {
  const origin = 'https://shop.test/';
  const longest = `${origin}${'a'.repeat(MAX_URL_LENGTH - origin.length)}`;
  const queried = `${longest.slice(0, -'?q=1'.length)}?q=1`;

  it('reads a URL up to the cap and writes a longer one as a marker', () => {
    expect(cleanLogUrl(longest, NOTHING_TYPED)).toBe(longest);
    expect(cleanLogUrl(`${longest}b`, NOTHING_TYPED)).toBe('[url]');
    expect(cleanLogText(`at ${queried} end`, NOTHING_TYPED)).toBe(
      `at ${longest.slice(0, -'?q=1'.length)} end`,
    );
    expect(cleanLogText(`at ${queried}b end`, NOTHING_TYPED)).toBe(
      'at [url] end',
    );
  });

  it('never reads a URL field past the cap', () => {
    const read: number[] = [];
    const counting: ValueRedactor = {
      ...NOTHING_TYPED,
      find: (text) => {
        read.push(text.length);
        return [];
      },
    };
    expect(cleanLogUrl(`${longest}b`, counting)).toBe('[url]');
    expect(cleanLogUrl(longest, counting)).toBe(longest);
    expect(Math.max(...read)).toBe(MAX_URL_LENGTH);
  });
});
