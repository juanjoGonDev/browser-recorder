import { describe, expect, it } from 'vitest';

import { reduceUrl } from '../../../src/shared/domain/reduce-url.ts';
import {
  clickEvent,
  fillEvent,
  gotoEvent,
  logOf,
  urlFields,
  urlFieldsOf,
} from '../../support/redaction-rig.ts';

const HOOK = 'https://hooks.test/services/T000/B000/XXXXSECRETXXXX?x=1';
const MIN_RUN = 4;

/** The runs of four characters of `value` that a field still holds, any case. */
function keptRuns(field: string, value: string): string[] {
  const kept = field
    .replaceAll(/\[redacted\]|\[url\]/gu, '\u0000')
    .toLowerCase();
  const typed = value.toLowerCase();
  return Array.from(
    { length: Math.max(0, typed.length - MIN_RUN + 1) },
    (_, at) => typed.slice(at, at + MIN_RUN),
  ).filter((run) => kept.includes(run));
}

/** The log of a run that typed `value`, went to `url` and saw it in every URL field. */
function fieldsFor(value: string, url: string): readonly string[] {
  return urlFieldsOf(
    logOf([fillEvent(value), gotoEvent(url), clickEvent()], urlFields(url)),
  );
}

describe('src/replay-run-log/domain/build-run-log.ts URL fields', () => {
  it.each([
    ['a typed URL without its scheme', HOOK.slice('https://'.length), HOOK],
    ['a path cut by the query', 'XXXXSECRETXXXX?x=1', HOOK],
    [
      'a path cut by the fragment',
      'MyPass#2024',
      'https://app.test/reset/MyPass#2024',
    ],
    [
      'credentials cut from the host',
      'admin:Sup3rPw@intranet',
      'https://admin:Sup3rPw@intranet.test/home',
    ],
  ])(
    'keeps no run of %s in any URL field, whatever the parser cut',
    (_shape, value, url) => {
      const fields = fieldsFor(value, url);
      expect(fields.flatMap((field) => keptRuns(field, value))).toStrictEqual(
        [],
      );
      expect(fields.join(' ')).not.toMatch(/[?#@]/u);
    },
  );

  it('reduces every URL field from its original text', () => {
    const url = 'https://user:pw@shop.test/cart?token=abc#frag';
    expect(fieldsFor('unrelated', url)).toStrictEqual(
      Array.from({ length: 4 }, () => 'https://shop.test/cart'),
    );
  });

  it('keeps the page of a step target and reduces its URL', () => {
    const log = logOf([
      fillEvent('unrelated'),
      gotoEvent('https://shop.test/a?k=v#f', 'page2'),
    ]);
    expect(log.steps[1]?.target).toBe('[page2] https://shop.test/a');
  });

  it.each([
    ['the page tag', 'page2', '[[redacted]] https://shop.test/a'],
    ['the tag and the scheme', 'e2] https', '[pag[redacted][url]'],
  ])('reads a value across %s of a step target', (_shape, value, target) => {
    const log = logOf([
      fillEvent(value),
      gotoEvent('https://shop.test/a', 'page2'),
    ]);
    expect(log.steps[1]?.target).toBe(target);
  });

  it.each([
    ['data:text/html,<b>hunter2-Secret</b>', 'data:'],
    ['blob:https://shop.test/0b1c-2d3e', 'blob:'],
    ['about:blank', 'about:blank'],
    ['not a URL at all', '[url]'],
  ])('reduces %j whole, never as prose', (url, expected) => {
    expect(fieldsFor('unrelated', url)).toStrictEqual(
      Array.from({ length: 4 }, () => expected),
    );
  });

  it('blanks a path segment and a host label in a URL field', () => {
    expect(
      fieldsFor('s3cret-Value', 'https://shop.test/a/s3cret-Value/z?q=1'),
    ).toContain('https://shop.test/a/[redacted]/z');
    expect(fieldsFor('mail', 'https://mail.example.test/inbox')).toContain(
      'https://[redacted].example.test/inbox',
    );
  });
});

describe('src/replay-run-log/domain/build-run-log.ts URL fields already shortened', () => {
  /** The generated script prints reduced URLs, so the log may only see these. */
  function shortenedFieldsFor(value: string, url: string): readonly string[] {
    return urlFieldsOf(
      logOf(
        [fillEvent(value), gotoEvent(reduceUrl(url)), clickEvent()],
        urlFields(reduceUrl(url)),
      ),
    );
  }

  it.each([
    {
      shape: 'a typed URL without its scheme',
      value: HOOK.slice('https://'.length),
      url: HOOK,
      piece: 'XXXXSECRETXXXX',
    },
    {
      shape: 'a path cut by the query',
      value: 'XXXXSECRETXXXX?x=1',
      url: HOOK,
      piece: 'XXXXSECRETXXXX',
    },
    {
      shape: 'a path cut by the fragment',
      value: 'MyPass#2024',
      url: 'https://app.test/reset/MyPass#2024',
      piece: 'MyPass',
    },
    {
      shape: 'an encoded path cut by the fragment',
      value: 'learn C# fast',
      url: 'https://shop.test/search/learn%20C#%20fast',
      piece: 'learn',
    },
    {
      shape: 'credentials cut from the host',
      value: 'admin:Sup3rPw@intranet',
      url: 'https://admin:Sup3rPw@intranet.test/home',
      piece: 'intranet',
    },
    {
      shape: 'a URL after a label',
      value: `Hook: ${HOOK}`,
      url: HOOK,
      piece: 'XXXXSECRETXXXX',
    },
    {
      shape: 'a URL after a space',
      value: ` ${HOOK}`,
      url: HOOK,
      piece: 'XXXXSECRETXXXX',
    },
  ])('blanks what a reduction left of $shape', ({ value, url, piece }) => {
    const fields = shortenedFieldsFor(value, url);
    expect(fields.filter((field) => field.includes(piece))).toStrictEqual([]);
    expect(fields.every((field) => /^(https:\/\/|\[)/u.test(field))).toBe(true);
  });

  it.each([
    ['a query', HOOK],
    ['a default port', HOOK.replace('.test/', '.test:443/')],
    ['another port', HOOK.replace('.test/', '.test:8443/')],
    ['credentials', HOOK.replace('://', '://admin:Sup3rPw@')],
  ])('keeps no part of a typed URL with %s, raw or reduced', (_form, value) => {
    for (const url of [value, reduceUrl(value)]) {
      const fields = urlFieldsOf(
        logOf([fillEvent(value), gotoEvent(url), clickEvent()], urlFields(url)),
      );
      expect(fields.join(' ')).not.toMatch(/XXXXSECRETXXXX|Sup3rPw|services/u);
    }
  });

  it.each([
    ['ends in wrapper punctuation', 'https://grüße)', 'gre)'],
    [
      'breaks a line inside its host',
      'https://intra\nnetabcdü',
      'intranetabcd',
    ],
  ])(
    'keeps no part of a typed URL that %s, as a browser parses it',
    (_shape, value, piece) => {
      const url = new URL(value).href;
      expect(fieldsFor(value, url).join(' ')).not.toContain(piece);
    },
  );

  it('blanks what a reduction left of a value in a message the script printed', () => {
    const log = logOf([fillEvent('MyPass#2024')], {
      errorMessage:
        'Blocked by the site at https://app.test/reset/MyPass (403)',
    });
    expect(log.error?.message).toBe(
      'Blocked by the site at https://app.test/reset/[redacted] (403)',
    );
  });
});
