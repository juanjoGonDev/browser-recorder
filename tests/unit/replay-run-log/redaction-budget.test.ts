import { describe, expect, it } from 'vitest';

import {
  buildRunLog,
  redactionWork,
} from '../../../src/replay-run-log/domain/build-run-log.ts';
import {
  DEGRADED_TEXT,
  DEGRADED_WARNING,
  REDACTION_WORK_BUDGET,
} from '../../../src/replay-run-log/domain/redaction-budget.ts';
import { URL_WORK } from '../../../src/replay-run-log/domain/redaction-work.ts';
import {
  clickEvent,
  fillEvent,
  gotoEvent,
  logOf,
  runInput,
} from '../../support/redaction-rig.ts';

const SECRET = 'hunter2-Secret';
const CSV_LINES = 24_000;
const SAME_VALUE_FILLS = 100;
const JSON_ITEMS = 1500;
/** The old matcher took 13.9 s and 9.2 s; this leaves a wide margin for CI. */
const BUILD_BOUND_MS = 2000;
/** Expanding the paste took seconds; reading it takes milliseconds. */
const TURN_DOWN_BOUND_MS = 300;

function csv(lines: number): string {
  return Array.from(
    { length: lines },
    (_, index) => `2026-12-05,order-${index},EUR,${(index * 37) % 1000}`,
  ).join('\n');
}

function timed<T>(work: () => T): { result: T; ms: number } {
  const start = performance.now();
  const result = work();
  return { result, ms: performance.now() - start };
}

describe('src/replay-run-log/domain/build-run-log.ts performance', () => {
  it('builds a log for a pasted value of 24,000 lines that share a prefix', () => {
    const paste = csv(CSV_LINES);
    const { result, ms } = timed(() =>
      logOf([fillEvent(paste), clickEvent()], {
        stderrTail: ['row 2026-12-05,order-17,EUR,629 rejected'],
      }),
    );
    expect(result.stderrTail).toStrictEqual(['row [redacted] rejected']);
    expect(ms).toBeLessThan(BUILD_BOUND_MS);
  });

  it('builds a log for 100 fills of the same 43 KiB value', () => {
    const body = JSON.stringify(
      Array.from({ length: JSON_ITEMS }, (_, id) => ({
        id,
        name: `item ${id}`,
      })),
    );
    const events = Array.from({ length: SAME_VALUE_FILLS }, () =>
      fillEvent(body),
    );
    const { result, ms } = timed(() =>
      logOf(events, { warnings: [`typed ${body}`] }),
    );
    expect(result.warnings).toStrictEqual(['typed [redacted]']);
    expect(ms).toBeLessThan(BUILD_BOUND_MS);
  });

  it('builds a log whose free text holds many nested and repeated URLs', () => {
    const nested = `https://a.test/${'https://b.test/x/'.repeat(5000)}`;
    const short = `https://a.test/${'https://b.test/x/'.repeat(200)}`;
    const { result, ms } = timed(() =>
      logOf([fillEvent(SECRET)], { stderrTail: [nested, nested, short] }),
    );
    expect(result.stderrTail).toStrictEqual([
      '[url]',
      '[url]',
      'https://a.test/[url]',
    ]);
    expect(ms).toBeLessThan(BUILD_BOUND_MS);
  });
});

describe('src/replay-run-log/domain/build-run-log.ts redaction budget', () => {
  const events = [fillEvent(SECRET), clickEvent()];
  const overrides = {
    errorMessage: `could not type ${SECRET}`,
    warnings: [`a ${SECRET}`, 'b'],
    stderrTail: [`tail ${SECRET}`],
    block: {
      step: 0,
      tab: 0,
      reason: 'status',
      status: 403,
      vendor: null,
      supportId: null,
      url: `https://site.test/${SECRET}`,
    },
    navigations: {
      entries: [
        {
          step: 0,
          tab: 0,
          status: 200,
          method: 'GET',
          url: 'https://a.test/',
          atMs: 1,
        },
      ],
      droppedCount: 4,
    },
  } as const;

  it('redacts a run whose work is the budget and withholds it one character over', () => {
    const input = runInput(events, overrides);
    const work = redactionWork(input);
    expect(buildRunLog(input, { workBudget: work }).error?.message).toBe(
      'could not type [redacted]',
    );
    expect(buildRunLog(input, { workBudget: work - 1 }).error?.message).toBe(
      DEGRADED_TEXT,
    );
  });

  it('counts the variants a value makes, not only its length', () => {
    const plain = runInput([fillEvent('x'.repeat(100))]);
    const wide = runInput([fillEvent('\u4e2d'.repeat(100))]);
    expect(redactionWork(wide) - redactionWork(plain)).toBeGreaterThanOrEqual(
      900,
    );
    const budget = redactionWork(plain);
    expect(buildRunLog(plain, { workBudget: budget }).warnings).toStrictEqual(
      [],
    );
    expect(buildRunLog(wide, { workBudget: budget }).warnings).toStrictEqual([
      DEGRADED_WARNING,
    ]);
  });

  it('counts a fixed work for each URL and what it can be written out as', () => {
    const plain = runInput([fillEvent(SECRET)], {
      stderrTail: ['see xxxxxxxa.b/ and xxxxxxxc.d/'],
    });
    const linked = runInput([fillEvent(SECRET)], {
      stderrTail: ['see http://a.b/ and http://c.d/'],
    });
    // Three spaces are each written as three characters: 37, read twice.
    expect(redactionWork(linked) - redactionWork(plain)).toBe(
      2 * 37 + 2 * URL_WORK,
    );
    const fielded = runInput([fillEvent(SECRET)], {
      stderrTail: ['see xxxxxxxa.b/ and xxxxxxxc.d/'],
      block: { ...overrides.block, url: 'abcd' },
    });
    expect(redactionWork(fielded) - redactionWork(plain)).toBe(
      2 * 4 + 2 * 4 + URL_WORK,
    );
  });

  it('counts the page tag a step target is read with', () => {
    const tagged = (page: 'page1' | 'page2') =>
      redactionWork(
        runInput([fillEvent(SECRET), gotoEvent('https://a.test/', page)]),
      );
    expect(tagged('page2') - tagged('page1')).toBe(2 * '[page2] '.length);
  });

  it('redacts the most distinct short values the budget allows within the bound', () => {
    const inputOf = (count: number) =>
      runInput(
        Array.from({ length: count }, (_, index) =>
          fillEvent(index.toString(36).padStart(4, '0')),
        ),
        { stderrTail: ['typed 0001'] },
      );
    const single = redactionWork(inputOf(1));
    const perValue = redactionWork(inputOf(2)) - single;
    const input = inputOf(
      1 + Math.floor((REDACTION_WORK_BUDGET - single) / perValue),
    );
    expect(redactionWork(input)).toBeGreaterThan(
      REDACTION_WORK_BUDGET - perValue,
    );
    const { result, ms } = timed(() => buildRunLog(input));
    expect(result.stderrTail).toStrictEqual(['typed [redacted]']);
    expect(ms).toBeLessThan(BUILD_BOUND_MS);
  });

  it('withholds the text when the free text alone is over the budget', () => {
    const input = runInput([fillEvent(SECRET)], {
      stderrTail: [`tail ${'z'.repeat(500)}`],
    });
    expect(buildRunLog(input, { workBudget: 400 }).stderrTail).toStrictEqual([
      DEGRADED_TEXT,
    ]);
  });

  it('turns down a paste of line breaks before expanding it', () => {
    const breaks = '\n'.repeat(REDACTION_WORK_BUDGET / 2);
    const { result, ms } = timed(() =>
      logOf([fillEvent(breaks)], { errorMessage: 'typed it' }),
    );
    expect(result.error?.message).toBe(DEGRADED_TEXT);
    expect(ms).toBeLessThan(TURN_DOWN_BOUND_MS);
  });

  it('keeps the structured fields and withholds every free-text field over the budget', () => {
    const log = buildRunLog(runInput(events, overrides), { workBudget: 10 });
    expect(JSON.stringify(log)).not.toContain(SECRET);
    expect(log).toMatchObject({
      version: 1,
      outcome: 'failed',
      exitCode: 1,
      recording: { slug: 'demo', name: DEGRADED_TEXT },
      error: { step: 0, message: DEGRADED_TEXT },
      block: { status: 403, url: DEGRADED_TEXT },
      stderrTail: [DEGRADED_TEXT],
    });
    expect(
      log.steps.map((step) => [step.index, step.kind, step.target]),
    ).toStrictEqual([
      [0, 'fill', DEGRADED_TEXT],
      [1, 'click', DEGRADED_TEXT],
    ]);
    expect(log.warnings).toStrictEqual([
      DEGRADED_WARNING,
      DEGRADED_TEXT,
      DEGRADED_TEXT,
    ]);
    expect(log.navigations).toMatchObject({
      droppedCount: 4,
      entries: [{ status: 200, method: 'GET', url: DEGRADED_TEXT }],
    });
  });

  it('writes the redacted log, not the placeholders, within the budget', () => {
    const log = buildRunLog(runInput(events, overrides), {
      workBudget: 10_000,
    });
    expect(log.error?.message).toBe('could not type [redacted]');
    expect(log.warnings).not.toContain(DEGRADED_WARNING);
  });

  it('degrades without redacting when the values alone are over the budget', () => {
    const huge = 'x'.repeat(REDACTION_WORK_BUDGET + 1);
    const { result, ms } = timed(() =>
      logOf([fillEvent(huge)], { errorMessage: `typed ${huge.slice(0, 30)}` }),
    );
    expect(result.error?.message).toBe(DEGRADED_TEXT);
    expect(ms).toBeLessThan(BUILD_BOUND_MS);
  });
});

/** The verifier's input: the longest URL the old budget let through. */
const HUGE_URL = `https://a/${'https://b/'.repeat(7)}${'中'.repeat(2_999_793)}`;
/** Far below the 1.2 to 4.2 s the old rule spent on it. */
const HUGE_URL_BOUND_MS = 500;
/** A log with a few short fields; the old rule wrote 27 MB. */
const SMALL_LOG_LENGTH = 5000;

describe('src/replay-run-log/domain/build-run-log.ts long URLs', () => {
  it('writes a URL longer than the cap as a marker, without reading it', () => {
    const input = runInput([
      fillEvent(SECRET),
      { offsetMs: 0, pageId: 'page1', kind: 'goto', url: HUGE_URL },
    ]);
    const { result, ms } = timed(() => buildRunLog(input));
    expect(result.steps[1]?.target).toBe('[url]');
    expect(JSON.stringify(result).length).toBeLessThan(SMALL_LOG_LENGTH);
    expect(ms).toBeLessThan(HUGE_URL_BOUND_MS);
  });

  it('counts what percent-encoding adds to a URL field', () => {
    const fieldOf = (path: string) =>
      runInput([fillEvent(SECRET)], {
        block: {
          step: 0,
          tab: 0,
          reason: 'status',
          status: 403,
          vendor: null,
          supportId: null,
          url: `https://a.test/${path}`,
        },
      });
    const ascii = redactionWork(fieldOf('x'.repeat(100)));
    const wide = redactionWork(fieldOf('中'.repeat(100)));
    expect(wide - ascii).toBe(2 * 8 * 100);
  });
});
