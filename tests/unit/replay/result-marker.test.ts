import { describe, expect, it } from 'vitest';

import { parseProgressLine } from '../../../src/replay/domain/parse-progress-line.ts';
import { decodeRunMarker } from '../../../src/replay/domain/run-markers.ts';
import { resultRecord } from '../../support/result-records.ts';

const lineOf = (payload: unknown) => `::result ${JSON.stringify(payload)}`;

describe('../../../src/shared/domain/read-result-record.ts', () => {
  it('reads a result of each declared shape', () => {
    const money = resultRecord({
      type: 'money',
      value: { amount: 5, currency: 'EUR' },
    });
    const list = resultRecord({ type: 'number', value: [1, 2] });
    for (const record of [money, list]) {
      expect(decodeRunMarker(lineOf(record))).toEqual({
        kind: 'result',
        result: record,
      });
    }
  });

  it('reads an error with its code and a skipped result with null', () => {
    const failed = resultRecord({
      status: 'error',
      value: null,
      code: 'parse-failed',
      message: 'no',
    });
    const skipped = resultRecord({ status: 'skipped', value: null });
    expect(decodeRunMarker(lineOf(failed))).not.toBeNull();
    expect(decodeRunMarker(lineOf(skipped))).not.toBeNull();
  });

  it('refuses a wrong type, an unknown code, status or name', () => {
    const refused = [
      resultRecord({ type: 'number', value: 'twelve' }),
      resultRecord({ status: 'skipped', value: 'kept' }),
      resultRecord({ status: 'passed' }),
      resultRecord({ name: '9x' }),
      resultRecord({ status: 'error', value: null, message: 'no code' }),
      resultRecord({ kind: 'assert', type: 'string', status: 'passed' }),
    ];
    for (const record of refused) {
      expect(decodeRunMarker(lineOf(record)), record.status).toBeNull();
    }
  });

  it('refuses oversized text, list and line', () => {
    const long = resultRecord({ value: 'a'.repeat(2001) });
    const many = resultRecord({
      value: Array.from({ length: 101 }, () => 'a'),
    });
    expect(decodeRunMarker(lineOf(long))).toBeNull();
    expect(decodeRunMarker(lineOf(many))).toBeNull();
    const padded = `::result {"x":"${'a'.repeat(21_000)}"}`;
    expect(decodeRunMarker(padded)).toBeNull();
  });

  it('notes a refused result line without keeping its text', () => {
    expect(parseProgressLine('::result {"secret":1}')).toEqual({
      kind: 'warning',
      message: 'A result marker was dropped.',
    });
  });
});
