import { describe, expect, it } from 'vitest';

import {
  buildResultEnvelope,
  type EnvelopeSource,
} from '../../../src/shared/domain/result-envelope.ts';
import { resultRecord } from '../../support/result-records.ts';

function source(overrides: Partial<EnvelopeSource> = {}): EnvelopeSource {
  return {
    runId: 'run-1',
    slug: 'check',
    status: 'succeeded',
    durationMs: 10,
    results: [],
    error: null,
    ...overrides,
  };
}

describe('src/shared/domain/result-envelope.ts', () => {
  it('lists results and maps names to values, assert without a type', () => {
    const assert = resultRecord({
      name: 'isAvailable',
      kind: 'assert',
      type: 'boolean',
      status: 'false',
      value: false,
    });
    const envelope = buildResultEnvelope(
      source({ results: [assert, resultRecord({ step: 1 })] }),
    );
    expect(envelope.output).toEqual({ isAvailable: false, price: 'text' });
    expect(envelope.results[0]).not.toHaveProperty('type');
    expect(envelope.results[1]).toMatchObject({ stepIndex: 1, type: 'string' });
    expect(envelope.error).toBeNull();
    expect(envelope.resultsVersion).toBe(1);
  });

  it('takes the error code from the result that failed the run', () => {
    const missing = resultRecord({ status: 'not-found', value: null });
    const envelope = buildResultEnvelope(
      source({
        status: 'failed',
        results: [missing],
        error: { step: 0, message: 'gone' },
      }),
    );
    expect(envelope.error).toEqual({
      code: 'not-found',
      stepIndex: 0,
      message: 'gone',
    });
  });

  it('names a cancel and a failure that no result explains', () => {
    const cancelled = buildResultEnvelope(source({ status: 'cancelled' }));
    const failed = buildResultEnvelope(source({ status: 'failed' }));
    expect(cancelled.error?.code).toBe('cancelled');
    expect(failed.error?.code).toBe('replay-failed');
  });
});
