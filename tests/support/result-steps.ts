import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';
import { cssTarget } from './workflow-steps.ts';

export type ExtractStep = Extract<RecordingEvent, { kind: 'extract' }>;
export type AssertStep = Extract<RecordingEvent, { kind: 'assert' }>;

export function extractStep(
  offsetMs: number,
  overrides: Partial<ExtractStep> = {},
): ExtractStep {
  return {
    kind: 'extract',
    offsetMs,
    pageId: 'page1',
    name: 'price',
    target: cssTarget('#price', 'Price'),
    source: { kind: 'text' },
    multiple: null,
    transforms: [],
    type: 'string',
    isRequired: true,
    windowMs: 5000,
    ...overrides,
  };
}

export function assertStep(
  offsetMs: number,
  overrides: Partial<AssertStep> = {},
): AssertStep {
  return {
    kind: 'assert',
    offsetMs,
    pageId: 'page1',
    name: 'isAvailable',
    condition: {
      windowMs: 5000,
      predicate: {
        kind: 'element',
        target: cssTarget('#buy', 'Buy'),
        state: 'visible',
      },
    },
    onFalse: 'continue',
    ...overrides,
  };
}
