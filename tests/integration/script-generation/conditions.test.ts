import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { Predicate } from '../../../src/shared/domain/condition.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import type { NodeRun } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const ENV = {
  BROWSER_RECORDER_HEADLESS: '1',
  BROWSER_RECORDER_TODAY: '2026-12-10',
  // The date matrix reads 2026-12-12T09:30:00Z as a day of this zone.
  TZ: 'UTC',
  // An empty path or flag is unset: never a real profile or keychain.
  BROWSER_RECORDER_USER_DATA_DIR: '',
  BROWSER_RECORDER_REAL_KEYCHAIN: '',
};
const LONG_BRANCH_MS = 15_000;
// Browser start-up and a slow runner stay far below the skipped branch.
const SKIPPED_RUN_LIMIT_MS = 10_000;
const CASE_SPACING_MS = 100;
const CONTINUE_MS = 1500;
const BANNER_WINDOW_MS = 2000;
// Two windows decided at their end would take longer than one run.
const NEGATED_WINDOW_MS = 8000;

const FIRST_PAGE: RecordingEvent = {
  kind: 'page-opened',
  offsetMs: 0,
  pageId: 'page1',
  openerPageId: null,
  cause: 'user',
  url: 'about:blank',
};

function css(selector: string): Target {
  return {
    locator: { kind: 'css', selector },
    nth: null,
    framePath: [],
    description: selector,
  };
}

function button(name: string): Target {
  return {
    locator: { kind: 'role', role: 'button', name },
    nth: null,
    framePath: [],
    description: name,
  };
}

function goto(url: string): RecordingEvent {
  return { kind: 'goto', offsetMs: 0, pageId: 'page1', url };
}

function click(offsetMs: number, target: Target): RecordingEvent {
  return {
    kind: 'click',
    offsetMs,
    pageId: 'page1',
    target,
    button: 'left',
    modifiers: [],
  };
}

function shift(offsetMs: number): RecordingEvent {
  return {
    kind: 'press',
    offsetMs,
    pageId: 'page1',
    target: null,
    key: 'Shift',
  };
}

function dialog(
  offsetMs: number,
  action: 'accept' | 'dismiss',
  ordinal: number,
): RecordingEvent {
  return {
    kind: 'dialog',
    offsetMs,
    pageId: 'page1',
    dialogType: 'confirm',
    message: 'Sure?',
    defaultValue: '',
    ordinal,
    action,
    promptText: null,
  };
}

interface Branches {
  readonly then: readonly RecordingEvent[];
  readonly else?: readonly RecordingEvent[];
  readonly windowMs?: number;
}

function when(
  offsetMs: number,
  predicate: Predicate,
  branches: Branches,
): RecordingEvent {
  return {
    kind: 'if',
    offsetMs,
    pageId: 'page1',
    condition: { predicate, windowMs: branches.windowMs ?? 0 },
    then: branches.then,
    else: branches.else ?? [],
  };
}

function visible(target: Target): Predicate {
  return { kind: 'element', target, state: 'visible' };
}

function skips(run: NodeRun): string[] {
  return [...run.stdout.matchAll(/^::skip (\d+) (\d+)$/gmu)].map(
    (match) => `${match[1]}-${match[2]}`,
  );
}

function steps(run: NodeRun): Map<number, number> {
  const found = run.stdout.matchAll(/^::step (\d+) (\d+)$/gmu);
  return new Map(
    [...found].map((match) => [Number(match[1]), Number(match[2])]),
  );
}

const SLOT = css('#slot');
const SLOT_TEXT = { kind: 'text' } as const;
const DATETIME = { kind: 'attribute', name: 'datetime' } as const;
const ABSENT = css('#absent');

/** Each predicate on the fixture page, with what it must decide. */
const MATRIX: readonly (readonly [string, Predicate, boolean])[] = [
  ['an element that appears late', visible(css('#late')), true],
  [
    'a datetime on or after today + 2',
    {
      kind: 'date',
      target: SLOT,
      source: DATETIME,
      formats: ['iso'],
      range: { kind: 'on-or-after', date: { kind: 'relative', days: 2 } },
    },
    true,
  ],
  [
    'a Spanish long date on a day',
    {
      kind: 'date',
      target: SLOT,
      source: SLOT_TEXT,
      formats: ['d MMMM yyyy'],
      range: { kind: 'on', date: { kind: 'absolute', date: '2026-12-12' } },
    },
    true,
  ],
  [
    'a day-first date before today',
    {
      kind: 'date',
      target: css('#day-first'),
      source: SLOT_TEXT,
      formats: ['dd/MM/yyyy'],
      range: { kind: 'before', date: { kind: 'relative', days: 0 } },
    },
    true,
  ],
  [
    'the same text read month first, after today',
    {
      kind: 'date',
      target: css('#day-first'),
      source: SLOT_TEXT,
      formats: ['MM/dd/yyyy'],
      range: { kind: 'after', date: { kind: 'relative', days: 0 } },
    },
    false,
  ],
  [
    'a date between yesterday and five days on',
    {
      kind: 'date',
      target: SLOT,
      source: DATETIME,
      formats: ['iso'],
      range: {
        kind: 'between',
        from: { kind: 'relative', days: -1 },
        to: { kind: 'relative', days: 5 },
      },
    },
    true,
  ],
  [
    'a European price above 1234',
    {
      kind: 'number',
      target: css('#price'),
      source: SLOT_TEXT,
      comparison: '>',
      value: { kind: 'literal', number: 1234 },
    },
    true,
  ],
  [
    'an input value equal to 3',
    {
      kind: 'number',
      target: css('#quantity'),
      source: { kind: 'value' },
      comparison: '=',
      value: { kind: 'literal', number: 3 },
    },
    true,
  ],
  [
    'a count of two items',
    {
      kind: 'count',
      target: css('.item'),
      comparison: '=',
      value: { kind: 'literal', number: 2 },
    },
    false,
  ],
  [
    'text that contains a word in any case',
    {
      kind: 'text',
      target: SLOT,
      source: SLOT_TEXT,
      operator: 'contains',
      value: { kind: 'literal', text: 'DICIEMBRE' },
      isCaseSensitive: false,
    },
    true,
  ],
  [
    'text that matches a pattern',
    {
      kind: 'text',
      target: SLOT,
      source: SLOT_TEXT,
      operator: 'matches',
      value: { kind: 'literal', text: '^12 de' },
      isCaseSensitive: true,
    },
    true,
  ],
  [
    'a URL that contains the page',
    {
      kind: 'url',
      operator: 'contains',
      value: { kind: 'literal', text: 'conditions.html' },
      isCaseSensitive: true,
    },
    true,
  ],
  [
    'a disabled button',
    { kind: 'element', target: css('#off'), state: 'disabled' },
    true,
  ],
  [
    'a disabled button as enabled',
    { kind: 'element', target: css('#off'), state: 'enabled' },
    false,
  ],
  [
    'not an absent element',
    {
      kind: 'not',
      predicate: { kind: 'element', target: ABSENT, state: 'exists' },
    },
    true,
  ],
  [
    'an absent element as hidden',
    { kind: 'element', target: ABSENT, state: 'hidden' },
    true,
  ],
  [
    'any of absent or a button text',
    {
      kind: 'any',
      predicates: [
        visible(ABSENT),
        {
          kind: 'text',
          target: css('#continue'),
          source: SLOT_TEXT,
          operator: 'equals',
          value: { kind: 'literal', text: 'Continue' },
          isCaseSensitive: true,
        },
      ],
    },
    true,
  ],
  [
    'all of three items and an absent element',
    {
      kind: 'all',
      predicates: [
        {
          kind: 'count',
          target: css('.item'),
          comparison: '>=',
          value: { kind: 'literal', number: 3 },
        },
        visible(ABSENT),
      ],
    },
    false,
  ],
];

/** Each case is an `if` and one step: the step after a false `if` is skipped. */
function matrixSteps(): RecordingEvent[] {
  return MATRIX.flatMap(([, predicate], position) => {
    const offsetMs = CASE_SPACING_MS * (position + 1);
    // The first case waits for an element that arrives after the load.
    const windowMs = position === 0 ? 2000 : 0;
    return [
      when(offsetMs, predicate, { then: [shift(offsetMs + 10)], windowMs }),
    ];
  });
}

describe('generated script with conditions', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('conditions-');
  });

  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  function execute(events: readonly RecordingEvent[]): Promise<NodeRun> {
    server.clearReports();
    return runNodeModule(
      generateScript(recordingOf(events, { schemaVersion: 3 })),
      {
        directory: scratch,
        files: {},
        env: ENV,
        shouldCloseStdin: false,
      },
    );
  }

  function cookieBanner(query: string): RecordingEvent[] {
    return [
      FIRST_PAGE,
      goto(server.urlFor(`conditions.html${query}`)),
      when(500, visible(button('Accept')), {
        then: [click(1000, button('Accept'))],
        windowMs: BANNER_WINDOW_MS,
      }),
      click(CONTINUE_MS, button('Continue')),
    ];
  }

  it('accepts the cookie banner when it shows and skips the click when it does not', async () => {
    const shown = await execute(cookieBanner(''));
    expect(shown.exitCode).toBe(0);
    expect(server.reports()).toEqual(['accepted', 'continued']);
    expect(skips(shown)).toEqual([]);

    const absent = await execute(cookieBanner('?banner=0'));
    expect(absent.exitCode).toBe(0);
    expect(server.reports()).toEqual(['continued']);
    expect(skips(absent)).toEqual(['3-3']);
    expect(steps(absent).has(3)).toBe(false);
    // The two seconds spent looking for the banner are not charged: the next
    // step keeps its recorded pause after the condition.
    const pauseAfterCondition =
      (steps(absent).get(4) ?? Number.NaN) -
      (steps(absent).get(2) ?? Number.NaN);
    expect(pauseAfterCondition).toBeLessThan(BANNER_WINDOW_MS);
  });

  it('never waits out the recorded time of a skipped branch', async () => {
    const startedAt = performance.now();
    const run = await execute([
      FIRST_PAGE,
      goto(server.urlFor('conditions.html?banner=0')),
      when(500, visible(button('Accept')), {
        then: [click(LONG_BRANCH_MS, button('Accept'))],
        windowMs: 500,
      }),
      click(LONG_BRANCH_MS + 100, button('Continue')),
    ]);
    expect(run.exitCode).toBe(0);
    expect(performance.now() - startedAt).toBeLessThan(SKIPPED_RUN_LIMIT_MS);
    // Marker times are schedule times: the clock moved past the block.
    expect(steps(run).get(4)).toBeGreaterThanOrEqual(LONG_BRANCH_MS);
    expect(server.reports()).toEqual(['continued']);
  });

  it('starts either branch after what the other recorded before it', async () => {
    const startedAt = performance.now();
    const run = await execute([
      FIRST_PAGE,
      goto(server.urlFor('conditions.html?banner=0')),
      when(100, visible(button('Accept')), {
        then: [shift(200), shift(LONG_BRANCH_MS)],
        else: [shift(LONG_BRANCH_MS + 100)],
      }),
      when(LONG_BRANCH_MS + 200, visible(button('Continue')), {
        then: [shift(2 * LONG_BRANCH_MS + 300)],
        else: [shift(LONG_BRANCH_MS + 300), shift(2 * LONG_BRANCH_MS + 200)],
      }),
    ]);
    expect(run.exitCode).toBe(0);
    expect(skips(run)).toEqual(['3-4', '8-9']);
    expect(performance.now() - startedAt).toBeLessThan(SKIPPED_RUN_LIMIT_MS);
  });

  it('decides every predicate, nests, keeps dialogs on the path and fails when ambiguous', async () => {
    const cases = matrixSteps();
    const after = CASE_SPACING_MS * (cases.length + 2);
    const inner = when(after + 20, visible(ABSENT), {
      then: [shift(after + 30)],
      else: [shift(after + 40)],
    });
    const run = await execute([
      FIRST_PAGE,
      goto(server.urlFor('conditions.html?banner=0')),
      ...cases,
      when(after, visible(button('Continue')), { then: [inner] }),
      when(after + 100, visible(ABSENT), {
        then: [
          click(after + 110, button('Ask')),
          dialog(after + 120, 'accept', 1),
        ],
      }),
      click(after + 200, button('Ask')),
      dialog(after + 210, 'dismiss', 2),
      when(after + 300, visible(css('.twin')), { then: [shift(after + 310)] }),
    ]);

    const falseCases = MATRIX.flatMap(([, , isTrue], position) => {
      const thenIndex = 3 + position * 2;
      return isTrue ? [] : [`${String(thenIndex)}-${String(thenIndex)}`];
    });
    const nestedIf = 2 + cases.length * 2;
    expect(skips(run)).toEqual([
      ...falseCases,
      `${String(nestedIf + 2)}-${String(nestedIf + 2)}`,
      `${String(nestedIf + 5)}-${String(nestedIf + 6)}`,
    ]);
    expect(server.reports()).toEqual(['confirm:false']);
    const ambiguousIf = nestedIf + 9;
    expect(run.stdout).toMatch(
      new RegExp(`^::error ${String(ambiguousIf)} .*matches 2 elements`, 'mu'),
    );
    expect(run.exitCode).toBe(1);
  });

  it('fails the run on a target the page cannot resolve instead of deciding false', async () => {
    const run = await execute([
      FIRST_PAGE,
      goto(server.urlFor('conditions.html')),
      when(100, visible(css('>>>not a selector((')), {
        then: [shift(200)],
        else: [shift(300)],
        windowMs: 300,
      }),
    ]);
    expect(run.exitCode).toBe(1);
    expect(run.stdout).toMatch(/^::error 2 /mu);
    expect(skips(run)).toEqual([]);
    expect(steps(run).has(3)).toBe(false);
    expect(steps(run).has(4)).toBe(false);
  });

  it('lets a negated check fail as soon as what it negates shows, and fails on a value it never reads', async () => {
    const totalOver100: Predicate = {
      kind: 'number',
      target: css('#total'),
      source: SLOT_TEXT,
      comparison: '>',
      value: { kind: 'literal', number: 100 },
    };
    const startedAt = performance.now();
    const negated = await execute([
      FIRST_PAGE,
      goto(server.urlFor('conditions.html?banner=late')),
      when(
        100,
        { kind: 'not', predicate: totalOver100 },
        {
          then: [shift(200)],
          else: [shift(300)],
          windowMs: NEGATED_WINDOW_MS,
        },
      ),
      when(
        400,
        { kind: 'not', predicate: visible(button('Accept')) },
        {
          then: [shift(500)],
          else: [shift(600)],
          windowMs: NEGATED_WINDOW_MS,
        },
      ),
    ]);
    expect(negated.exitCode).toBe(0);
    expect(skips(negated)).toEqual(['3-3', '6-6']);
    // Each decision came when the page changed, not at the end of a window.
    expect(performance.now() - startedAt).toBeLessThan(NEGATED_WINDOW_MS);

    const unread = await execute([
      FIRST_PAGE,
      goto(server.urlFor('conditions.html?banner=0')),
      when(
        100,
        { ...totalOver100, target: css('#pending') },
        {
          then: [shift(200)],
          windowMs: 300,
        },
      ),
    ]);
    expect(unread.exitCode).toBe(1);
    expect(unread.stdout).toMatch(
      /^::error 2 .*Could not read a number from the condition target/mu,
    );
    expect(skips(unread)).toEqual([]);
  });
});
