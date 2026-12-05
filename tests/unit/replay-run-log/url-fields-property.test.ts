import { domainToUnicode } from 'node:url';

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

const RUNS = 3000;
const SEED = 20_261_206;
const MIN_RUN = 4;
/** Only typed values hold these; the hosts, schemes and markers never do. */
const SECRET = Array.from('QVXZJKY789');
const IS_SECRET = /[qvxzjky789]/u;
const LABELS = ['Hook: ', ' ', '<', '"'];
const MARKER = /\[redacted\]|\[url\]/gu;

type Random = () => number;

/** mulberry32: a fixed seed makes a failure reproducible. */
function randomFrom(seed: number): Random {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function between(random: Random, low: number, high: number): number {
  return low + Math.floor(random() * (high - low + 1));
}

function secretRun(random: Random, length: number): string {
  return Array.from(
    { length },
    () => SECRET[Math.floor(random() * SECRET.length)],
  ).join('');
}

/** A URL with secret runs in every part, the parts a reduction drops included. */
function urlOf(random: Random): string {
  const run = (low: number, high: number): string =>
    secretRun(random, between(random, low, high));
  const userinfo = random() < 0.3 ? `${run(4, 4)}:${run(5, 5)}@` : '';
  const port = random() < 0.2 ? ':8443' : '';
  const query = random() < 0.6 ? `?${run(2, 6)}=${run(2, 6)}` : '';
  const fragment = random() < 0.4 ? `#${run(2, 6)}` : '';
  return `https://${userinfo}site.test${port}/${run(3, 8)}/${run(3, 8)}${query}${fragment}`;
}

/** A typed value taken from the URL: whole, without its scheme, inside a longer value, or any cut of it. */
function valueOf(random: Random, url: string): string {
  const body = url.slice('https://'.length);
  const shape = random();
  if (shape < 0.2) return url;
  if (shape < 0.4) return body;
  const label = LABELS[Math.floor(random() * LABELS.length)] ?? '';
  if (shape < 0.55) return `${label}${url}`;
  const start = between(random, 0, body.length - 5);
  return body.slice(start, between(random, start + MIN_RUN, body.length));
}

/** A window of the value that a field keeps and that the URL holds nowhere but in the value. */
function leakIn(field: string, value: string, url: string): string {
  const kept = field.replaceAll(MARKER, '\u0000').toLowerCase();
  const at = url.indexOf(value);
  const elsewhere = (
    at === -1 ? url : `${url.slice(0, at)}\u0000${url.slice(at + value.length)}`
  ).toLowerCase();
  const typed = value.toLowerCase();
  for (let start = 0; start + MIN_RUN <= typed.length; start += 1) {
    const window = typed.slice(start, start + MIN_RUN);
    if (!IS_SECRET.test(window)) continue;
    if (kept.includes(window) && !elsewhere.includes(window)) return window;
  }
  return '';
}

/** A URL field that keeps credentials, a query or a fragment. */
function keepsHiddenPart(field: string): boolean {
  return /[?#@]/u.test(field);
}

function leaksOf(random: Random): string[] {
  const url = urlOf(random);
  const value = valueOf(random, url);
  const leaks: string[] = [];
  for (const arrived of [url, reduceUrl(url)]) {
    const log = logOf([fillEvent(value), gotoEvent(arrived), clickEvent()], {
      ...urlFields(arrived),
      errorMessage: `page.goto failed at ${arrived}`,
    });
    const fields = [...urlFieldsOf(log), log.error?.message ?? ''];
    const bad = fields.filter(
      (field) => leakIn(field, value, url) !== '' || keepsHiddenPart(field),
    );
    if (bad.length > 0)
      leaks.push(`${value} at ${arrived}: ${bad.join(' | ')}`);
  }
  return leaks;
}

const SHAPE_RUNS = 300;
const WORD_LETTERS = [...SECRET, ...Array.from('aeonm')];
const WIDE_LETTERS = Array.from('éñЖ中Ωü');
const DOT_ABOVE = '̇';
/** A run that holds one of these came from the typed value, not from a template. */
const IS_TYPED = /[qvxzjky789]|[^\u0000-\u007f]/u;

/** NFKC and full case folding as JavaScript maps case, a backslash read as a URL parser reads it. */
function folded(text: string): string {
  return text
    .normalize('NFKC')
    .toUpperCase()
    .toLowerCase()
    .replaceAll(DOT_ABOVE, '')
    .replaceAll('\\', '/');
}

/** The field as a browser shows it: percent escapes and punycode labels decoded. */
function shown(field: string): string {
  return field
    .replaceAll(/(?:%[\da-f]{2})+/giu, (escapes) => {
      try {
        return decodeURIComponent(escapes);
      } catch {
        return escapes;
      }
    })
    .replaceAll(/xn--[\da-z-]+/giu, (label) => domainToUnicode(label) || label);
}

/** The runs of four characters of `value` a field keeps, as written or as shown. */
function runsKept(field: string, value: string): string[] {
  const kept = field.replaceAll(MARKER, '\u0000');
  const views = [kept, shown(kept)].map(folded);
  const typed = folded(value);
  return Array.from(
    { length: Math.max(0, typed.length - MIN_RUN + 1) },
    (_, at) => typed.slice(at, at + MIN_RUN),
  ).filter((run) => views.some((view) => view.includes(run)));
}

/** Every URL field and the error message of a run that typed `value` and went to `url`. */
function fieldsAt(value: string, url: string): string[] {
  const href = new URL(url).href;
  return [href, reduceUrl(href)].flatMap((arrived) => {
    const log = logOf([fillEvent(value), gotoEvent(arrived), clickEvent()], {
      ...urlFields(arrived),
      errorMessage: `page.goto failed at ${arrived}`,
    });
    return [...urlFieldsOf(log), log.error?.message ?? ''];
  });
}

function word(random: Random, low: number, high: number): string {
  return Array.from(
    { length: between(random, low, high) },
    () => WORD_LETTERS[Math.floor(random() * WORD_LETTERS.length)],
  ).join('');
}

function wideWord(random: Random): string {
  const ascii = word(random, 3, 8);
  const at = between(random, 0, ascii.length);
  const wide = WIDE_LETTERS[Math.floor(random() * WIDE_LETTERS.length)] ?? '';
  return `${ascii.slice(0, at)}${wide}${ascii.slice(at)}`;
}

type Shape = (random: Random) => { value: string; url: string };

function pick(random: Random, options: readonly string[]): string {
  return options[Math.floor(random() * options.length)] ?? '';
}

/** The shapes of the round-2 verify report, each a value and the URL a browser makes of it. */
const SHAPES: Record<string, Shape> = {
  'A: a trailing space ends a path': (random) => {
    const value = `${word(random, 6, 14)}${pick(random, [' ', '  '])}`;
    return { value, url: `https://shop.test/u/${value}` };
  },
  'A: words with inner spaces': (random) => {
    const value = `${word(random, 3, 6)} ${word(random, 3, 6)} `;
    return { value, url: `https://shop.test/search/${value}` };
  },
  'B: a schemeless host with a default port': (random) => {
    const port = pick(random, [':443', ':0443', ':']);
    const value = `${word(random, 3, 8)}.${word(random, 3, 8)}.test${port}/${word(random, 3, 8)}`;
    return { value, url: `https://${value}` };
  },
  'B: credentials and a default port': (random) => {
    const value = `admin:${word(random, 6, 14)}@${word(random, 3, 8)}.test:443/${word(random, 3, 8)}`;
    return { value, url: `https://${value}` };
  },
  'C: an @ in the path': (random) => {
    const tail = pick(random, ['@', 'u/', 'users/a@']);
    const value = `admin:${word(random, 6, 14)}@${word(random, 3, 8)}.test/${tail}${word(random, 3, 8)}`;
    return { value, url: `https://${value}` };
  },
  'D: a typed URL, a default port and an @ in the path': (random) => {
    const value = `https://admin@${word(random, 3, 8)}.test:443/${word(random, 2, 6)}@${word(random, 4, 8)}`;
    return { value, url: value };
  },
  'E: a schemeless non-ASCII host': (random) => {
    const value = `${wideWord(random)}.test/${word(random, 4, 8)}`;
    return { value, url: `https://${value}` };
  },
  'E: a value that is part of a non-ASCII label': (random) => {
    const value = wideWord(random);
    return { value, url: `https://${value}-shop.test/p` };
  },
};

describe('src/replay-run-log/domain/build-run-log.ts URL fields a parser normalizes', () => {
  it.each([
    ['a trailing space', 'nW22eemW3W ', 'https://shop.test/u/nW22eemW3W '],
    ['inner spaces', 'my QVZJ secret ', 'https://shop.test/q/my QVZJ secret '],
    ['a schemeless host', 'QVZJ.kyqv.test/KYQV', 'https://QVZJ.kyqv.test/KYQV'],
    ['a default port', 'QVZJ.test:443/KYQV', 'https://QVZJ.test:443/KYQV'],
    [
      'an @ in the path',
      'admin:pw@intranet.test/users/QVZJ@corp',
      'https://admin:pw@intranet.test/users/QVZJ@corp',
    ],
    ['a partial IDN label', 'kzxñv7', 'https://abkzxñv7-shop.test/p'],
    ['a leading backslash', '\\!ZQ', 'https://shop.test/p/\\!ZQ'],
    [
      'an upper-case echo of \u00df',
      'QVZ\u00dfKY7',
      'https://shop.test/u/QVZSSKY7',
    ],
    [
      'a fullwidth host',
      '\uff51\uff56\uff5a\uff4a',
      'https://\uff51\uff56\uff5a\uff4a.test/p',
    ],
    ['an ASCII echo of \u0130', 'Q\u0130K7', 'https://shop.test/u/QIK7'],
    ['a Turkish upper-case echo', 'QiZ7', 'https://shop.test/u/Q\u0130Z7'],
  ])(
    'keeps no run of a value with %s in any URL field',
    (_shape, value, url) => {
      const fields = fieldsAt(value, url);
      expect(fields.flatMap((field) => runsKept(field, value))).toStrictEqual(
        [],
      );
    },
  );

  it.each(Object.entries(SHAPES))(
    `keeps no run of ${String(SHAPE_RUNS)} values of shape %s`,
    (name, shape) => {
      const random = randomFrom(SEED + name.length);
      const leaks = Array.from({ length: SHAPE_RUNS }, () => {
        const { value, url } = shape(random);
        const kept = fieldsAt(value, url).flatMap((field) =>
          runsKept(field, value).filter((run) => IS_TYPED.test(run)),
        );
        return kept.length === 0 ? [] : [`${value}: ${kept.join(' ')}`];
      }).flat();
      expect(leaks.slice(0, 3)).toStrictEqual([]);
    },
  );
});

describe('src/replay-run-log/domain/build-run-log.ts URL fields property', () => {
  it(`leaves no 4 characters of ${RUNS} typed values in a URL field, raw or already reduced`, () => {
    const random = randomFrom(SEED);
    const leaks = Array.from({ length: RUNS }, () => leaksOf(random)).flat();
    expect(leaks.slice(0, 3)).toStrictEqual([]);
    expect(leaks).toHaveLength(0);
  });
});
