import { describe, expect, it } from 'vitest';

import { buildRunLog } from '../../../src/replay-run-log/domain/build-run-log.ts';
import { collectTypedValues } from '../../../src/replay-run-log/domain/redact-values.ts';
import { variantsOf } from '../../../src/replay-run-log/domain/value-variants.ts';
import type { RunLogInput } from '../../../src/replay-run-log/domain/run-log.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';

const MIN_CHECKED_LENGTH = 4;
const CREDENTIALED = 'https://user:pw@site.test/cb?code=SECRET#f';
const HTTP_CREDENTIALED = 'http://user:pw@site.test/cb?code=SECRET#f';
const PORTED = 'https://u:pw@site.test:8080/cb?code=SECRET#f';
const SHOP = 'https://a.test/p/segment-secret/z?q=SECRET#f';

const CASES: readonly (readonly [string, readonly string[]])[] = [
  [
    'https://site.test/cb',
    ['https://site.test/cb?code=SECRET#frag', CREDENTIALED],
  ],
  ['https://site.test', ['callback https://site.test/cb?code=SECRET#frag']],
  ['https', [CREDENTIALED]],
  ['HTTPS', ['HTTPS://user:pw@site.test/cb?code=SECRET']],
  ['site', [CREDENTIALED]],
  ['test', [CREDENTIALED]],
  ['site.test', [CREDENTIALED]],
  ['user:pw@site.test', [CREDENTIALED]],
  ['//site.test/cb', ['https://site.test/cb?code=SECRET#f']],
  ['ttps:', [CREDENTIALED]],
  ['https://s', ['https://user:pw@s.test/?code=SECRET']],
  ['site.test:8080', [PORTED]],
  ['8080', [PORTED]],
  ['cb?code=SECRET', ['https://site.test/cb?code=SECRET#f']],
  ['x https://b.test/y', ['https://a.test/x https://b.test/y?q=SECRET#f']],
  ['a.test/x https://b.test', ['https://a.test/x https://b.test/y?q=S#f']],
  ['segment-secret', [SHOP]],
  ['segment secret', ['https://a.test/p/segment%20secret/z?q=SECRET#f']],
  ['café & bar', ['https://a.test/p/caf%C3%A9%20&%20bar?q=SECRET#f']],
  ['100% sure #1', ['https://a.test/p/100%25%20sure%20%231?q=SECRET#f']],
  ['mail', ['https://mail.example.test/inbox?q=S#f']],
  ['example', ['https://mail.example.test/inbox?q=S#f']],
  ['etc/file', ['file:///etc/file?x=1']],
  ['https:', [CREDENTIALED]],
  ['http:', [HTTP_CREDENTIALED]],
  ['https://user', [CREDENTIALED]],
  ['ps://', [CREDENTIALED]],
  ['://user', [CREDENTIALED]],
  ['https:/', [CREDENTIALED]],
  ['https//', [CREDENTIALED]],
  ['user:pw', [CREDENTIALED]],
  ['https://user:pw@', [CREDENTIALED]],
  ['https://user:pw@site.test/cb', [CREDENTIALED]],
];

const LEAK_MARKERS = ['SECRET', 'pw@', 'pw:', '#f', '?code', '?q'];

function fill(value: string): RecordingEvent {
  return {
    kind: 'fill',
    value,
    pageId: 'page1',
    offsetMs: 0,
    isSensitive: false,
    target: {
      locator: { kind: 'label', text: 'x' },
      nth: null,
      framePath: [],
      description: 'x',
    },
  };
}

function logFor(typed: string, url: string): string {
  const input: RunLogInput = {
    recording: {
      slug: 'd',
      name: 'Demo',
      browser: {
        browserId: 'bundled',
        profileMode: 'ephemeral',
        sourceProfile: null,
      },
      events: [fill(typed)],
    },
    timing: 'recorded',
    startedAt: new Date(0),
    durationMs: 1,
    outcome: 'failed',
    exitCode: 1,
    errorMessage: `err ${url}`,
    errorStepIndex: 0,
    steps: [],
    block: { kind: 'x', url, reason: 'r' },
    navigations: { entries: [{ url }], droppedCount: 0 },
    requests: { entries: [{ url }], droppedCount: 0 },
    evidence: [],
    warnings: [`w ${url}`],
    stderrTail: [url],
  } as unknown as RunLogInput;
  return JSON.stringify(buildRunLog(input));
}

const ROWS = CASES.flatMap(([typed, urls]) =>
  urls.map((url) => [typed, url] as const),
);

describe('src/replay-run-log/domain/build-run-log.ts credential privacy', () => {
  it.each(ROWS)('keeps %j out of the log for %s', (typed, url) => {
    const logged = logFor(typed, url).toLowerCase();
    const variants = collectTypedValues([fill(typed)])
      .flatMap(variantsOf)
      .filter((variant) => variant.length >= MIN_CHECKED_LENGTH);
    for (const variant of variants) {
      expect(logged).not.toContain(variant.toLowerCase());
    }
  });

  it.each(ROWS)(
    'drops userinfo, query and fragment for %j in %s',
    (typed, url) => {
      const logged = logFor(typed, url);
      for (const marker of LEAK_MARKERS) {
        expect(logged).not.toContain(marker);
      }
    },
  );

  it('keeps a typed value out of the description of a url condition', () => {
    const typed = 'AccountSecret?mode=private';
    const condition = {
      windowMs: 1000,
      predicate: {
        kind: 'url',
        operator: 'contains',
        value: { text: typed },
        isCaseSensitive: true,
      },
    };
    const step = {
      kind: 'if',
      pageId: 'page1',
      offsetMs: 10,
      condition,
      then: [],
      else: [],
    } as unknown as RecordingEvent;
    const input = {
      recording: {
        slug: 'd',
        name: 'Demo',
        browser: {
          browserId: 'bundled',
          profileMode: 'ephemeral',
          sourceProfile: null,
        },
        events: [fill(typed), step],
      },
      timing: 'recorded',
      startedAt: new Date(0),
      durationMs: 1,
      outcome: 'passed',
      exitCode: 0,
      errorMessage: null,
      errorStepIndex: null,
      block: null,
      steps: [{ index: 1, status: 'done', elapsedMs: 5, driftMs: 0 }],
      navigations: { entries: [], droppedCount: 0 },
      requests: { entries: [], droppedCount: 0 },
      evidence: [],
      warnings: [],
      stderrTail: [],
    } as unknown as RunLogInput;
    const logged = JSON.stringify(buildRunLog(input));
    expect(logged).toContain('URL contains');
    expect(logged).not.toContain('AccountSecret');
    expect(logged).not.toContain('mode=private');
  });
});
