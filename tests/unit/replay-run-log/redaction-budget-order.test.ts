import { beforeEach, describe, expect, it, vi } from 'vitest';

import { buildRunLog } from '../../../src/replay-run-log/domain/build-run-log.ts';
import {
  DEGRADED_TEXT,
  REDACTION_WORK_BUDGET,
} from '../../../src/replay-run-log/domain/redaction-budget.ts';
import * as redactValues from '../../../src/replay-run-log/domain/redact-values.ts';
import { fillEvent, runInput } from '../../support/redaction-rig.ts';

// Spies that call through: they only record that the expanding steps ran.
vi.mock(
  '../../../src/replay-run-log/domain/redact-values.ts',
  async (importOriginal) => {
    const actual = await importOriginal<typeof redactValues>();
    return {
      ...actual,
      prepareValues: vi.fn(actual.prepareValues),
      createRedactor: vi.fn(actual.createRedactor),
    };
  },
);

const OVER_BUDGET_PASTES = [
  ['line breaks', '\n'.repeat(REDACTION_WORK_BUDGET / 2)],
  ['one long value', 'x'.repeat(REDACTION_WORK_BUDGET + 1)],
] as const;

describe('src/replay-run-log/domain/build-run-log.ts order of the budget check', () => {
  beforeEach(() => {
    vi.mocked(redactValues.prepareValues).mockClear();
    vi.mocked(redactValues.createRedactor).mockClear();
  });

  it.each(OVER_BUDGET_PASTES)(
    'withholds the text of a paste of %s without expanding its variants',
    (_name, paste) => {
      const log = buildRunLog(
        runInput([fillEvent(paste)], { errorMessage: 'typed it' }),
      );

      expect(log.error?.message).toBe(DEGRADED_TEXT);
      expect(redactValues.prepareValues).not.toHaveBeenCalled();
      expect(redactValues.createRedactor).not.toHaveBeenCalled();
    },
  );

  it('expands the variants once when the run is within the budget', () => {
    const log = buildRunLog(
      runInput([fillEvent('hunter2-Secret')], {
        errorMessage: 'typed hunter2-Secret',
      }),
    );

    expect(log.error?.message).toBe('typed [redacted]');
    expect(redactValues.prepareValues).toHaveBeenCalledTimes(1);
    expect(redactValues.createRedactor).toHaveBeenCalledTimes(1);
  });
});
