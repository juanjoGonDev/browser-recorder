import { describe, expect, it } from 'vitest';

import {
  clickEvent,
  fillEvent,
  gotoEvent,
  logOf,
  urlFields,
  urlFieldsOf,
} from '../../support/redaction-rig.ts';

const HOOK = 'https://hooks.test/services/T000/B000/XXXXSECRETXXXX?x=1';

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
    'reads %s in the original URL, so no reduction can cut it',
    (_shape, value, url) => {
      expect(fieldsFor(value, url)).toStrictEqual([
        '[url]',
        '[url]',
        '[url]',
        '[url]',
      ]);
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
