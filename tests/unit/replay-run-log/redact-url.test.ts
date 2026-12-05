import { describe, expect, it } from 'vitest';

import { canonicalUnits } from '../../../src/replay-run-log/domain/canonical-text.ts';
import { createGramIndex } from '../../../src/replay-run-log/domain/gram-index.ts';
import {
  redactUrl,
  type UrlPart,
} from '../../../src/replay-run-log/domain/redact-url.ts';

/** The URL as the rule writes it, without the free-text final pass. */
function written(url: string, ...values: string[]): string {
  const grams = createGramIndex(values.map(canonicalUnits));
  const parts = redactUrl(url, grams);
  if (parts === null) return '[url]';
  return parts
    .map((part: UrlPart) => ('text' in part ? part.text : `[${part.marker}]`))
    .join('');
}

describe('src/replay-run-log/domain/redact-url.ts', () => {
  it('keeps scheme, host, port and path, and drops credentials, query and fragment', () => {
    expect(written('https://u:pw@Shop.test:8443/a/b?q=1#f')).toBe(
      'https://shop.test:8443/a/b',
    );
    expect(written('http://shop.test')).toBe('http://shop.test/');
  });

  it('blanks each piece that shares a run of four characters with a typed value', () => {
    expect(written('https://shop.test/a/xQVZJx/b', 'QVZJKY')).toBe(
      'https://shop.test/a/[redacted]/b',
    );
    expect(written('https://mail.example.test/inbox', 'mail')).toBe(
      'https://[redacted].example.test/inbox',
    );
    expect(written('https://shop.test:8443/a', '8443')).toBe(
      'https://shop.test:[redacted]/a',
    );
  });

  it('checks the runs that cross a separator between short pieces', () => {
    expect(written('https://k9.co/p/x', 'K9.co:8080')).toBe(
      'https://[redacted].[redacted]/p/x',
    );
    expect(written('https://shop.test/p/ab/cd', 'b/cd')).toBe(
      'https://shop.test/p/[redacted]/[redacted]',
    );
  });

  it('checks a piece in the form a browser shows it, decoded', () => {
    expect(
      written('https://shop.test/q/my%20QVZJ%20secret', 'my QVZJ secret '),
    ).toBe('https://shop.test/q/[redacted]');
    expect(written('https://xn--1qem2mnaq-shop-vnb.test/p', '1Qem2mñnaQ')).toBe(
      'https://[redacted].test/p',
    );
    expect(
      written('https://shop.test/%E4%B8%AD%E6%96%87%E5%AD%97x', '中文字x'),
    ).toBe('https://shop.test/[redacted]');
  });

  it('checks a host label as written and as shown', () => {
    expect(written('https://xn--caf-dma.test/', 'zzxn--caf')).toBe(
      'https://[redacted].test/',
    );
    expect(written('https://caf\u00e9.test/', 'caf\u00e9')).toBe(
      'https://[redacted].test/',
    );
  });

  it('turns the whole URL into a marker when the scheme shares a run or it does not parse', () => {
    expect(written('https://shop.test/a', 'xhttp')).toBe('[url]');
    expect(written('not a url')).toBe('[url]');
    expect(written('https://')).toBe('[url]');
  });

  it('turns a URL nested in the path into a marker', () => {
    expect(written('https://a.test/r/https://user:pw@b.test/x?k=1')).toBe(
      'https://a.test/r/[url]',
    );
    expect(written('about:https://user:pw@inner.test/x?q=1#f')).toBe(
      'about:[url]',
    );
  });

  it('turns an authority with credentials nested in the path into a marker', () => {
    expect(written('https://a.test/p//user:pw@b.test/x')).toBe(
      'https://a.test/p/[url]',
    );
    expect(written('https:pw@z://user@[::1]/x')).toBe('https://z/[url]');
    expect(written('https://a.test/p//b/users/a@corp')).toBe(
      'https://a.test/p//b/users/a@corp',
    );
  });

  it('keeps only the scheme of a URL that is not a web or about URL', () => {
    expect(written('data:text/html,<p>x</p>')).toBe('data:');
    expect(written('blob:https://shop.test/0b1c')).toBe('blob:');
    expect(written('about:blank')).toBe('about:blank');
    expect(written('file:///etc/file', 'etc/file')).toBe('[url]');
  });
});
