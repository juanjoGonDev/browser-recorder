import type { ResultRecord } from '../../src/shared/domain/result-record.ts';

export function resultRecord(
  overrides: Partial<ResultRecord> = {},
): ResultRecord {
  return {
    name: 'price',
    kind: 'extract',
    step: 0,
    type: 'string',
    status: 'ok',
    value: 'text',
    ...overrides,
  };
}
