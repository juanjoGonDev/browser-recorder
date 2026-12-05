import { describe, expect, it } from 'vitest';

import { buildRunLog } from '../../../src/replay-run-log/domain/build-run-log.ts';
import {
  DEGRADED_TEXT,
  DEGRADED_WARNING,
  REDACTION_WORK_BUDGET,
} from '../../../src/replay-run-log/domain/redaction-budget.ts';
import {
  clickEvent,
  fillEvent,
  logOf,
  runInput,
} from '../../support/redaction-rig.ts';

const SECRET = 'hunter2-Secret';
const CSV_LINES = 24_000;
const SAME_VALUE_FILLS = 100;
const JSON_ITEMS = 1500;
/** The old matcher took 13.9 s and 9.2 s; this leaves a wide margin for CI. */
const BUILD_BOUND_MS = 2000;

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
    const { result, ms } = timed(() =>
      logOf([fillEvent(SECRET)], { stderrTail: [nested, nested] }),
    );
    expect(result.stderrTail[0]?.endsWith('/[url]')).toBe(true);
    expect(result.stderrTail[0]?.length).toBeLessThan(200);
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

  it('names the budget in characters of values plus text', () => {
    expect(REDACTION_WORK_BUDGET).toBeGreaterThan(CSV_LINES * 30);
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
