import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';
import type { Recording } from '../../src/shared/domain/recording.ts';
import { recordingOf } from './golden-recordings.ts';
import {
  cssTarget,
  pickFirst,
  repeatUntil,
  slotCondition,
  type PickFirst,
  type Repeat,
} from './workflow-steps.ts';

export const NEXT_MONTH = cssTarget('#next', 'next month');
const PAUSE_MS = 200;

export interface BookingOptions {
  /** The page and its query, such as `booking-calendar.html?open=2027-02-03`. */
  readonly url: string;
  readonly maxIterations?: number;
  readonly ifExhausted?: Repeat['ifExhausted'];
  readonly pick?: Partial<PickFirst>;
  /** Wait for the slots of each month for this long before paging again. */
  readonly untilWindowMs?: number;
  /** Leave the repeat out: only the pick runs. */
  readonly isPickOnly?: boolean;
}

function pageClick(offsetMs: number): RecordingEvent {
  return {
    kind: 'click',
    offsetMs,
    pageId: 'page1',
    target: NEXT_MONTH,
    button: 'left',
    modifiers: [],
  };
}

/** Page to the first month with a slot on or after `from`, then book it. */
export function bookingRecording(options: BookingOptions): Recording {
  const { url, untilWindowMs = 500 } = options;
  const lead: RecordingEvent[] = [
    {
      kind: 'page-opened',
      offsetMs: 0,
      pageId: 'page1',
      openerPageId: null,
      cause: 'user',
      url: 'about:blank',
    },
    { kind: 'goto', offsetMs: 0, pageId: 'page1', url },
  ];
  const paging = repeatUntil(PAUSE_MS, [pageClick(PAUSE_MS * 2)], {
    until: slotCondition(untilWindowMs),
    maxIterations: options.maxIterations ?? 4,
    ifExhausted: options.ifExhausted ?? 'fail',
  });
  const pick = pickFirst(PAUSE_MS * 4, {
    windowMs: untilWindowMs,
    ...options.pick,
  });
  return recordingOf([...lead, ...(options.isPickOnly ? [] : [paging]), pick], {
    schemaVersion: 3,
    inputs: [
      {
        name: 'from',
        type: 'date',
        isRequired: false,
        default: { kind: 'relative', days: 0 },
      },
    ],
  });
}
