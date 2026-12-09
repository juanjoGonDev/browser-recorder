import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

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

interface ConditionRuntime {
  readonly conditionError: new (message: string) => Error;
  readonly patternTimeoutMs: number;
  readonly matchesText: (actual: string | null, match: TextMatch) => boolean;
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
    `${conditionPrelude}\nreturn { conditionError: ConditionError, patternTimeoutMs: PATTERN_TIMEOUT_MS, matchesText, observeCondition };`,
  ) as (vmModule: typeof vm, waitMs: number) => ConditionRuntime;
  return factory(vm, DEFAULT_WAIT_MS);
}

const runtime = loadRuntime();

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
): Promise<{ readonly isTrue: boolean; readonly tookMs: number }> {
  const startedAt = performance.now();
  const isTrue = await runtime.observeCondition(
    { page: OPEN_PAGE, windowMs: WINDOW_MS },
    evaluate,
    {
      env: {},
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
});
