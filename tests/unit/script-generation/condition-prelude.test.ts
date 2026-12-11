import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

import {
  isCalendarDay,
  parseLocaleNumber,
  parseWholeNumber,
} from '../../../src/shared/domain/condition.ts';
import { conditionPrelude } from '../../../src/script-generation/domain/condition-prelude.ts';

interface TextMatch {
  readonly operator: 'contains' | 'equals' | 'matches';
  readonly text: string;
  readonly isCaseSensitive: boolean;
}

/** The locator calls a condition makes, answered from a script of values. */
interface FakeLocator {
  readonly count: () => Promise<number>;
  readonly isVisible: () => Promise<boolean>;
  readonly isEnabled: (options?: { timeout: number }) => Promise<boolean>;
  readonly innerText: (options?: { timeout: number }) => Promise<string>;
}

type Result = 'holds' | 'fails' | 'pending';
type Leaf = Promise<Result> | Result;

/** The probe calls a rendered predicate makes. */
interface Probe {
  readonly state: (locator: FakeLocator, state: string) => Promise<Result>;
  readonly number: (
    locator: FakeLocator,
    source: { kind: 'text' },
  ) => Promise<unknown>;
  readonly compare: (actual: unknown, comparison: string, n: number) => Result;
  readonly inRange: (day: unknown, range: unknown) => Result;
  readonly not: (result: Result) => Result;
  readonly all: (parts: readonly (() => Leaf)[]) => Promise<Result>;
  readonly any: (parts: readonly (() => Leaf)[]) => Promise<Result>;
}

interface Observation {
  readonly page: {
    isClosed: () => boolean;
    waitForLoadState: () => Promise<void>;
  };
  readonly windowMs: number;
}

interface DecisionSpec extends Observation {
  readonly then: readonly [number, number] | null;
  readonly else: readonly [number, number] | null;
}

interface ConditionOptions {
  readonly env: Record<string, string>;
  readonly sleep: (ms: number) => Promise<void>;
  readonly skipped: Set<number>;
  readonly print: (line: string) => void;
  readonly pause: (ms: number) => void;
  readonly guard: <T>(work: Promise<T>) => Promise<T>;
}

interface QueuedStep {
  readonly index: number;
}

interface ConditionRuntime {
  readonly conditionError: new (message: string) => Error;
  readonly patternTimeoutMs: number;
  readonly minReadTimeoutMs: number;
  readonly matchesText: (actual: string | null, match: TextMatch) => boolean;
  readonly parseLocaleNumber: (text: string) => number;
  readonly createConditions: (options: ConditionOptions) => {
    decide: (
      spec: DecisionSpec,
      evaluate: (probe: Probe) => Promise<Result>,
    ) => Promise<boolean>;
  };
  readonly nextLive: (
    queue: QueuedStep[],
    skipped: ReadonlySet<number>,
  ) => QueuedStep | undefined;
  readonly parseDay: (
    text: string,
    formats: readonly string[],
  ) => number | null;
  readonly observeCondition: (
    spec: Observation,
    evaluate: (probe: Probe) => Promise<Result>,
    options: {
      env: Record<string, string>;
      sleep: (ms: number) => Promise<void>;
    },
  ) => Promise<boolean>;
}

const DEFAULT_WAIT_MS = 10_000;
// Well above the bound, far below a pattern that runs without end.
const SLOW_RUNNER_MS = 2000;

/** Evaluates the condition runtime the way a generated script carries it. */
function loadRuntime(): ConditionRuntime {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    'vm',
    'DEFAULT_WAIT_MS',
    `${conditionPrelude}\nreturn { conditionError: ConditionError, patternTimeoutMs: PATTERN_TIMEOUT_MS, minReadTimeoutMs: MIN_READ_TIMEOUT_MS, matchesText, parseLocaleNumber, parseDay, createConditions, nextLive, observeCondition };`,
  ) as (vmModule: typeof vm, waitMs: number) => ConditionRuntime;
  return factory(vm, DEFAULT_WAIT_MS);
}

const runtime = loadRuntime();

const NBSP = '\u00a0';
const NARROW_NBSP = '\u202f';
const THIN_SPACE = '\u2009';
const MINUS = '\u2212';
const HUGE = '9'.repeat(400);

/** The first number in a text, read by the domain and by the script alike. */
const FIRST_NUMBERS: readonly (readonly [string, number])[] = [
  ['42', 42],
  ['Total: 42 items', 42],
  ['+7', 7],
  ['-3', -3],
  [`${MINUS}5`, -5],
  [`${MINUS}1.234,5`, -1234.5],
  ['1 234', 1234],
  [`1${NBSP}234`, 1234],
  [`1${NARROW_NBSP}234,5`, 1234.5],
  [`1${THIN_SPACE}234`, 1234],
  ['1\t234', 1],
  ['1\n234', 1],
  ['1.234', 1234],
  ['1,234', 1234],
  ['1,5', 1.5],
  ['0,123', 0.123],
  ['1.234,56', 1234.56],
  ['1,234.56', 1234.56],
  ['1,234,567', 1234567],
  ['12 345,67', 12345.67],
  ['abc', Number.NaN],
  ['', Number.NaN],
  [HUGE, Number.NaN],
];

/** The whole text must be one number: what a form field accepts. */
const WHOLE_NUMBERS: readonly (readonly [string, number])[] = [
  ['2', 2],
  [' 7 ', 7],
  ['1,5', 1.5],
  ['1.5', 1.5],
  [`${MINUS}3`, -3],
  ['1 234', 1234],
  ['5 items', Number.NaN],
  ['1\t2', Number.NaN],
  ['', Number.NaN],
  [HUGE, Number.NaN],
];

function matches(text: string, pattern: string): boolean {
  return runtime.matchesText(text, {
    operator: 'matches',
    text: pattern,
    isCaseSensitive: true,
  });
}

const LATE_MS = 150;
const WINDOW_MS = 600;
const NUMBER_SOURCE = { kind: 'text' } as const;
const OPEN_PAGE = {
  isClosed: () => false,
  waitForLoadState: () => Promise.resolve(),
};

/** An element whose text is `before` until `LATE_MS`, then `after`, or gone. */
function lateElement(before: string | null, after: string | null): FakeLocator {
  const startedAt = performance.now();
  const now = (): string | null =>
    performance.now() - startedAt < LATE_MS ? before : after;
  return {
    count: () => Promise.resolve(now() === null ? 0 : 1),
    isVisible: () => Promise.resolve(now() !== null),
    isEnabled: () => Promise.resolve(true),
    innerText: () => Promise.resolve(now() ?? ''),
  };
}

/** The decision and how long it took. */
async function decide(
  evaluate: (probe: Probe) => Promise<Result>,
  windowMs: number = WINDOW_MS,
  env: Record<string, string> = {},
): Promise<{ readonly isTrue: boolean; readonly tookMs: number }> {
  const startedAt = performance.now();
  const isTrue = await runtime.observeCondition(
    { page: OPEN_PAGE, windowMs },
    evaluate,
    {
      env,
      sleep: (ms) =>
        new Promise((resolve) => {
          setTimeout(resolve, ms);
        }),
    },
  );
  return { isTrue, tookMs: performance.now() - startedAt };
}

describe('src/script-generation/domain/condition-prelude.ts', () => {
  describe('checks that resolve over the window', () => {
    it('keeps waiting while a number reads as text, so not stays false once it shows', async () => {
      const total = lateElement('Loading…', '150');
      const decision = await decide(async (probe) =>
        probe.not(
          probe.compare(await probe.number(total, NUMBER_SOURCE), '>', 100),
        ),
      );
      expect(decision.isTrue).toBe(false);
      expect(decision.tookMs).toBeGreaterThanOrEqual(LATE_MS);
      expect(decision.tookMs).toBeLessThan(WINDOW_MS);
    });

    it('fails the run when a present value is still unreadable at the end', async () => {
      const total = lateElement('Loading…', 'Loading…');
      await expect(
        decide(async (probe) =>
          probe.not(
            probe.compare(await probe.number(total, NUMBER_SOURCE), '>', 100),
          ),
        ),
      ).rejects.toThrow('Could not read a number from the condition target');
    });

    it('decides not visible false as soon as a late banner shows', async () => {
      const banner = lateElement(null, 'Cookies');
      const decision = await decide(async (probe) =>
        probe.not(await probe.state(banner, 'visible')),
      );
      expect(decision.isTrue).toBe(false);
      expect(decision.tookMs).toBeLessThan(WINDOW_MS);
    });

    it('decides not visible true only when the window ends without the banner', async () => {
      const banner = lateElement(null, null);
      const decision = await decide(async (probe) =>
        probe.not(await probe.state(banner, 'visible')),
      );
      expect(decision.isTrue).toBe(true);
      expect(decision.tookMs).toBeGreaterThanOrEqual(WINDOW_MS);
    });

    it('decides hidden true at once, as a check of its own', async () => {
      const banner = lateElement(null, 'Cookies');
      const decision = await decide((probe) => probe.state(banner, 'hidden'));
      expect(decision.isTrue).toBe(true);
      expect(decision.tookMs).toBeLessThan(LATE_MS);
    });

    it('decides a group only on checks that resolved', async () => {
      const banner = lateElement(null, 'Cookies');
      const absent = lateElement(null, null);
      const anyOf = await decide((probe) =>
        probe.any([
          async () => probe.not(await probe.state(absent, 'visible')),
          () => probe.state(banner, 'visible'),
        ]),
      );
      expect(anyOf.isTrue).toBe(true);
      expect(anyOf.tookMs).toBeGreaterThanOrEqual(LATE_MS);
      expect(anyOf.tookMs).toBeLessThan(WINDOW_MS);
      const allOf = await decide((probe) =>
        probe.all([
          async () => probe.not(await probe.state(banner, 'visible')),
          () => probe.state(absent, 'visible'),
        ]),
      );
      expect(allOf.isTrue).toBe(false);
      expect(allOf.tookMs).toBeLessThan(WINDOW_MS);
    });
  });

  describe('waits inside the window', () => {
    /** An element whose probes record the timeout they were given. */
    function recording(waits: number[]): FakeLocator {
      const wait = (options?: { timeout: number }) => {
        waits.push(options?.timeout ?? Number.POSITIVE_INFINITY);
      };
      return {
        count: () => Promise.resolve(1),
        isVisible: () => Promise.resolve(true),
        isEnabled: (options) => {
          wait(options);
          return Promise.resolve(false);
        },
        innerText: (options) => {
          wait(options);
          return Promise.resolve('12');
        },
      };
    }

    it('never waits for isEnabled past the end of the window', async () => {
      const waits: number[] = [];
      const button = recording(waits);
      const decision = await decide(
        (probe) => probe.state(button, 'enabled'),
        WINDOW_MS,
      );
      expect(decision.isTrue).toBe(false);
      expect(waits.length).toBeGreaterThan(2);
      expect(Math.max(...waits)).toBeLessThanOrEqual(WINDOW_MS);
      expect(waits.at(-1)).toBeLessThan(waits[0] ?? 0);
      expect(Math.min(...waits)).toBeGreaterThanOrEqual(
        runtime.minReadTimeoutMs,
      );
    });

    it('gives a window shorter than the floor only the floor', async () => {
      const waits: number[] = [];
      const shortWindowMs = 50;
      await decide(
        (probe) => probe.state(recording(waits), 'enabled'),
        shortWindowMs,
      );
      expect(waits.length).toBeGreaterThan(0);
      expect(
        waits.every(
          (wait) => wait === Math.max(shortWindowMs, runtime.minReadTimeoutMs),
        ),
      ).toBe(true);
    });

    it('bounds the read of a number the same way', async () => {
      const waits: number[] = [];
      const shortWindowMs = 50;
      await decide(
        async (probe) =>
          probe.compare(
            await probe.number(recording(waits), NUMBER_SOURCE),
            '>',
            100,
          ),
        shortWindowMs,
      );
      expect(waits.length).toBeGreaterThan(0);
      expect(
        waits.every(
          (wait) => wait === Math.max(shortWindowMs, runtime.minReadTimeoutMs),
        ),
      ).toBe(true);
    });

    it('takes the timeout of a read after the slow presence check, not before', async () => {
      const waits: number[] = [];
      const slowMs = 600;
      const windowMs = 1200;
      const slow: FakeLocator = {
        ...recording(waits),
        count: async () => {
          await new Promise((resolve) => setTimeout(resolve, slowMs));
          return 1;
        },
      };
      await decide(
        async (probe) =>
          probe.compare(await probe.number(slow, NUMBER_SOURCE), '>', 100),
        windowMs,
      );
      expect(waits.length).toBeGreaterThan(0);
      expect(Math.max(...waits)).toBeLessThan(windowMs - slowMs + 150);
    });
  });

  describe('dates', () => {
    const msPerDay = 86_400_000;

    /** The calendar day of an instant on this machine, as a day number. */
    function localDay(instant: string): number {
      const date = new Date(instant);
      return (
        Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / msPerDay
      );
    }

    /** Runs `work` with the machine zone set to `zone`, then restores it. */
    function withZone<T>(zone: string, work: () => T): T {
      const saved = process.env['TZ'];
      process.env['TZ'] = zone;
      try {
        return work();
      } finally {
        if (saved === undefined) delete process.env['TZ'];
        else process.env['TZ'] = saved;
      }
    }

    function utcDay(year: number, month: number, day: number): number {
      return Date.UTC(year, month - 1, day) / msPerDay;
    }

    it.each([
      '2026-12-09T23:30:00-05:00',
      '2026-12-09T00:30:00+05:00',
      '2026-12-09T23:30:00Z',
      '2026-12-09T23:30:00.250+0200',
      '2026-12-10T01:15Z',
    ])('converts the date-time %s to the local day', (text) => {
      expect(runtime.parseDay(`Posted ${text} by Ana`, ['iso'])).toBe(
        localDay(text),
      );
    });

    it.each([
      '2026-12-09T01:00:00+02',
      '2026-12-09T01:00:00+0200',
      '2026-12-09T01:00:00+02:00',
      '2026-12-08T23:00:00Z',
    ])('reads the zone of %s in hours, hours and minutes, or Z', (text) => {
      // Every spelling is the instant 2026-12-08T23:00Z: 13:00 on the 9th at +14.
      expect(
        withZone('Pacific/Kiritimati', () => runtime.parseDay(text, ['iso'])),
      ).toBe(utcDay(2026, 12, 9));
    });

    it.each([
      ['2026-12-10T02:00:00Z', 'America/New_York', utcDay(2026, 12, 9)],
      ['2026-12-09T23:30:00-05:00', 'America/New_York', utcDay(2026, 12, 9)],
      ['2026-12-09T01:00:00+02', 'America/New_York', utcDay(2026, 12, 8)],
      ['2026-12-09T23:00:00Z', 'Pacific/Kiritimati', utcDay(2026, 12, 10)],
    ])('puts %s on a fixed local day in %s', (text, zone, expected) => {
      expect(withZone(zone, () => runtime.parseDay(text, ['iso']))).toBe(
        expected,
      );
    });

    it('keeps the written day of a date-time that has no zone', () => {
      expect(runtime.parseDay('2026-12-09T23:30:00', ['iso'])).toBe(
        utcDay(2026, 12, 9),
      );
    });

    it('reads a plain day and ignores a zone it cannot place', () => {
      expect(runtime.parseDay('on 2026-12-09.', ['iso'])).toBe(
        utcDay(2026, 12, 9),
      );
      expect(runtime.parseDay('2026-12-09T99:99:00Z', ['iso'])).toBeNull();
    });
  });

  describe('a closed page', () => {
    const closedPage = { ...OPEN_PAGE, isClosed: () => true };

    it('fails the run before looking at a tab that is already closed', async () => {
      const evaluate = vi.fn(() => Promise.resolve('holds' as Result));
      await expect(
        runtime.observeCondition(
          { page: closedPage, windowMs: WINDOW_MS },
          evaluate,
          { env: {}, sleep: () => Promise.resolve() },
        ),
      ).rejects.toThrow('The tab of the condition is closed');
      expect(evaluate).not.toHaveBeenCalled();
    });

    it('fails the run when the tab closes while the window runs', async () => {
      let isClosed = false;
      const page = { ...OPEN_PAGE, isClosed: () => isClosed };
      await expect(
        runtime.observeCondition(
          { page, windowMs: WINDOW_MS },
          () => Promise.resolve('pending' as Result),
          {
            env: {},
            sleep: () => {
              isClosed = true;
              return Promise.resolve();
            },
          },
        ),
      ).rejects.toThrow('The tab of the condition is closed');
    });
  });

  describe('today', () => {
    const todayRange = { kind: 'on', date: { kind: 'relative', days: 0 } };

    it.each(['tomorrow', '2026-02-30', '9/12/2026', '2026-12-9'])(
      'fails the run when BROWSER_RECORDER_TODAY is %s',
      async (pinned) => {
        await expect(
          decide((probe) => Promise.resolve(probe.inRange(0, todayRange)), 0, {
            BROWSER_RECORDER_TODAY: pinned,
          }),
        ).rejects.toThrow(
          'BROWSER_RECORDER_TODAY must be a day written yyyy-MM-dd',
        );
      },
    );

    it('pins today to the day written, so a run is reproducible', async () => {
      const day = runtime.parseDay('9 December 2026', ['d MMMM yyyy']);
      const check = (pinned: string) =>
        decide((probe) => Promise.resolve(probe.inRange(day, todayRange)), 0, {
          BROWSER_RECORDER_TODAY: pinned,
        });
      expect((await check('2026-12-09')).isTrue).toBe(true);
      expect((await check('2026-12-10')).isTrue).toBe(false);
    });

    it('uses the local day of the machine when nothing is pinned or it is empty', async () => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(2026, 11, 10, 23, 59, 59));
      const now = new Date();
      const today = `${String(now.getFullYear())}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      const day = runtime.parseDay(today, ['iso']);
      const check = (env: Record<string, string>) =>
        decide(
          (probe) => Promise.resolve(probe.inRange(day, todayRange)),
          0,
          env,
        );
      try {
        expect((await check({})).isTrue).toBe(true);
        expect((await check({ BROWSER_RECORDER_TODAY: '' })).isTrue).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  describe('calendar edges', () => {
    const iso = (text: string) => runtime.parseDay(text, ['iso']);

    it.each([
      '2026-02-30T12:00:00Z',
      '2026-02-30T12:00:00+02:00',
      '2024-02-29T25:00',
      '2024-02-29T10:60',
      '2024-02-29T10:30:61',
      '2026-13-01',
    ])('finds no date in %s', (text) => {
      expect(iso(text)).toBeNull();
    });

    it('keeps the written day of a valid unzoned date-time', () => {
      expect(iso('2024-02-29T23:59')).toBe(iso('2024-02-29'));
      expect(iso('2024-02-29T00:00:59')).toBe(iso('2024-02-29'));
    });

    it('keeps years below 100 apart and real', () => {
      const first = iso('0099-12-31');
      const next = iso('0100-01-01');
      expect(first).not.toBeNull();
      expect((next ?? 0) - (first ?? 0)).toBe(1);
      expect(iso('0000-02-29')).not.toBeNull();
      expect(iso('0001-02-29')).toBeNull();
      expect(isCalendarDay('0000-02-29')).toBe(true);
      expect(isCalendarDay('0001-02-29')).toBe(false);
    });
  });

  describe('month names', () => {
    const msPerDay = 86_400_000;
    const read = (text: string) => runtime.parseDay(text, ['d MMMM yyyy']);
    const day = (year: number, month: number, date: number) =>
      Date.UTC(year, month - 1, date) / msPerDay;

    it.each([
      ['9 December 2026', day(2026, 12, 9)],
      ['9 DECEMBER 2026', day(2026, 12, 9)],
      ['9 de diciembre de 2026', day(2026, 12, 9)],
      ['1 setiembre 2026', day(2026, 9, 1)],
      ['1 sept. 2026', day(2026, 9, 1)],
      ['3 ene 2026', day(2026, 1, 3)],
      ['3 enero 2026', day(2026, 1, 3)],
      ['15 mar 2026', day(2026, 3, 15)],
      ['2 May 2026', day(2026, 5, 2)],
      ['Posted 21 Nov 2026 at noon', day(2026, 11, 21)],
    ])('reads %s', (text, expected) => {
      expect(read(text)).toBe(expected);
    });

    it.each([
      '9 Decembar 2026',
      '9 ma 2026',
      '9 foo 2026',
      '31 February 2026',
      '9 December 26',
    ])('finds no date in %s', (text) => {
      expect(read(text)).toBeNull();
    });

    it('moves on to the next date in the text when one is not real', () => {
      expect(read('31 febrero 2026 or 2 abril 2026')).toBe(day(2026, 4, 2));
    });
  });

  describe('a decision', () => {
    function decisionOptions() {
      const lines: string[] = [];
      const pauses: number[] = [];
      const options: ConditionOptions = {
        env: {},
        sleep: () => Promise.resolve(),
        skipped: new Set<number>(),
        print: (line) => lines.push(line),
        pause: (ms) => pauses.push(ms),
        guard: (work) => work,
      };
      return { options, lines, pauses };
    }

    const spec: DecisionSpec = {
      page: OPEN_PAGE,
      windowMs: 0,
      then: [1, 2],
      else: [3, 3],
    };

    it('skips the else branch when the condition holds', async () => {
      const { options, lines, pauses } = decisionOptions();
      const isTrue = await runtime
        .createConditions(options)
        .decide(spec, () => Promise.resolve('holds'));
      expect(isTrue).toBe(true);
      expect(lines).toEqual(['::skip 3 3']);
      expect([...options.skipped]).toEqual([3]);
      expect(pauses).toHaveLength(1);
    });

    it('skips the then branch when it does not, and an empty branch skips nothing', async () => {
      const { options, lines } = decisionOptions();
      const conditions = runtime.createConditions(options);
      const fails = () => Promise.resolve('fails' as Result);
      expect(await conditions.decide(spec, fails)).toBe(false);
      expect(lines).toEqual(['::skip 1 2']);
      expect([...options.skipped]).toEqual([1, 2]);
      const bare = { ...spec, then: null, else: null };
      expect(await conditions.decide(bare, fails)).toBe(false);
      expect(lines).toHaveLength(1);
    });

    it('reports the time spent even when the observation fails', async () => {
      const { options, pauses } = decisionOptions();
      const closed = { ...spec, page: { ...OPEN_PAGE, isClosed: () => true } };
      await expect(
        runtime
          .createConditions(options)
          .decide(closed, () => Promise.resolve('holds')),
      ).rejects.toThrow('closed');
      expect(pauses).toHaveLength(1);
    });

    it('hands a dialog or a file chooser only to a step that runs', () => {
      const queue = [{ index: 4 }, { index: 5 }, { index: 9 }];
      const skipped = new Set([4, 5]);
      expect(runtime.nextLive(queue, skipped)).toEqual({ index: 9 });
      expect(runtime.nextLive(queue, skipped)).toBeUndefined();
    });
  });

  describe('patterns', () => {
    it.each([
      ['(.|\\s)*Total$', `${'a \n'.repeat(666)}!`],
      ['(\\d|\\d\\d)*$', `${'1'.repeat(1999)}x`],
      ['(a|a)+$', `${'a'.repeat(1999)}b`],
      ['(.*a){12}$', `${'a'.repeat(1999)}b`],
    ])(
      'stops %s on 2000 characters within the bound and fails the run',
      (pattern, text) => {
        const startedAt = performance.now();
        expect(() => matches(text, pattern)).toThrow(runtime.conditionError);
        expect(() => matches(text, pattern)).toThrow(
          `took longer than ${String(runtime.patternTimeoutMs)} ms`,
        );
        expect(performance.now() - startedAt).toBeLessThan(SLOW_RUNNER_MS);
      },
    );

    it('matches a bounded pattern as a regular expression would', () => {
      expect(matches('Total: 12', '^Total: \\d+$')).toBe(true);
      expect(matches('Subtotal: 12', '^Total')).toBe(false);
      expect(
        runtime.matchesText('TOTAL', {
          operator: 'matches',
          text: '^total$',
          isCaseSensitive: false,
        }),
      ).toBe(true);
    });
  });
  describe('number parsing', () => {
    it.each(FIRST_NUMBERS)('reads %j as %d in the script', (text, expected) => {
      expect(runtime.parseLocaleNumber(text)).toBe(expected);
    });

    it.each(FIRST_NUMBERS)('reads %j as %d in the domain', (text, expected) => {
      expect(parseLocaleNumber(text)).toBe(expected);
    });

    it.each(WHOLE_NUMBERS)(
      'reads the whole text %j as %d',
      (text, expected) => {
        expect(parseWholeNumber(text)).toBe(expected);
      },
    );
  });
});
