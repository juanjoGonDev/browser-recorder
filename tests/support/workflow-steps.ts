import type {
  CandidateCheck,
  Condition,
} from '../../src/shared/domain/condition.ts';
import type { Target } from '../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';

export type PickFirst = Extract<RecordingEvent, { kind: 'pick-first' }>;
export type Repeat = Extract<RecordingEvent, { kind: 'repeat' }>;

export function cssTarget(selector: string, description = selector): Target {
  return {
    locator: { kind: 'css', selector },
    nth: null,
    framePath: [],
    description,
  };
}

export const SLOTS = cssTarget('button.slot', 'slot buttons');

/** A slot whose `data-date` is on or after the input `from`. */
export const SLOT_ON_OR_AFTER_FROM: CandidateCheck = {
  kind: 'all',
  predicates: [
    { kind: 'element', state: 'enabled' },
    {
      kind: 'date',
      source: { kind: 'attribute', name: 'data-date' },
      formats: ['iso'],
      range: { kind: 'on-or-after', date: { kind: 'input', name: 'from' } },
    },
  ],
};

export function pickFirst(
  offsetMs: number,
  overrides: Partial<PickFirst> = {},
): PickFirst {
  return {
    kind: 'pick-first',
    offsetMs,
    pageId: 'page1',
    target: SLOTS,
    where: SLOT_ON_OR_AFTER_FROM,
    action: { kind: 'click' },
    windowMs: 5000,
    maxCandidates: 100,
    ifNone: 'fail',
    ...overrides,
  };
}

export function slotCondition(windowMs = 3000): Condition {
  return {
    windowMs,
    predicate: {
      kind: 'some',
      target: SLOTS,
      where: SLOT_ON_OR_AFTER_FROM,
      maxCandidates: 100,
    },
  };
}

export function repeatUntil(
  offsetMs: number,
  body: readonly RecordingEvent[],
  overrides: Partial<Repeat> = {},
): Repeat {
  return {
    kind: 'repeat',
    offsetMs,
    pageId: 'page1',
    until: slotCondition(),
    maxIterations: 12,
    ifExhausted: 'fail',
    body,
    ...overrides,
  };
}
