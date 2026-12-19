import { describe, expect, it } from 'vitest';

import type { Condition } from '../../../src/shared/domain/condition.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { managedRepeatProblem } from '../../../src/mcp-server/domain/managed-repeat-policy.ts';

const CONDITION: Condition = {
  predicate: { kind: 'input-is-true', name: 'noAppointment' },
  windowMs: 0,
};

function repeatStep(
  options: {
    readonly hasRetryGuard?: boolean;
    readonly ifExhausted?: 'fail' | 'continue';
  } = {},
): RecordingEvent {
  return {
    kind: 'repeat',
    offsetMs: 0,
    pageId: 'page1',
    until: CONDITION,
    ...(options.hasRetryGuard ? { retryWhen: CONDITION } : {}),
    maxIterations: 15,
    ifExhausted: options.ifExhausted ?? 'fail',
    body: [],
  };
}

describe('src/mcp-server/domain/managed-repeat-policy.ts', () => {
  it('requires a repeat before starting a managed replay', () => {
    expect(managedRepeatProblem([])).toBe('no-repeat');
  });

  it('rejects repeats without an expected retry-state guard', () => {
    expect(managedRepeatProblem([repeatStep()])).toBe('unguarded-repeat');
  });

  it('rejects repeats that continue after their local limit', () => {
    expect(
      managedRepeatProblem([
        repeatStep({ hasRetryGuard: true, ifExhausted: 'continue' }),
      ]),
    ).toBe('continue-on-exhaustion');
  });

  it('accepts guarded repeats nested in either branch', () => {
    const conditional: RecordingEvent = {
      kind: 'if',
      offsetMs: 0,
      pageId: 'page1',
      condition: CONDITION,
      then: [repeatStep({ hasRetryGuard: true })],
      else: [repeatStep({ hasRetryGuard: true })],
    };

    expect(managedRepeatProblem([conditional])).toBeNull();
  });
});
