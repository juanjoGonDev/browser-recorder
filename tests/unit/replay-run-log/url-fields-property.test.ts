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

describe('src/replay-run-log/domain/build-run-log.ts URL fields property', () => {
  it(`leaves no 4 characters of ${RUNS} typed values in a URL field, raw or already reduced`, () => {
    const random = randomFrom(SEED);
    const leaks = Array.from({ length: RUNS }, () => leaksOf(random)).flat();
    expect(leaks.slice(0, 3)).toStrictEqual([]);
    expect(leaks).toHaveLength(0);
  });
});
