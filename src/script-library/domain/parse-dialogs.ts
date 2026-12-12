import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';

type Fields = Readonly<Record<string, unknown>>;
type DialogEvent = Extract<RecordingEvent, { kind: 'dialog' }>;

const ACTIONS: readonly unknown[] = ['accept', 'dismiss', null];

export function readDialog(fields: Fields, field: string): RecordingEvent {
  const { ordinal, defaultValue, action } = fields;
  const isOrdinalBad =
    ordinal !== undefined &&
    !(typeof ordinal === 'number' && Number.isInteger(ordinal) && ordinal >= 1);
  if (isOrdinalBad) return fail(`${field}.ordinal`, 'a whole number from 1');
  if (defaultValue !== undefined && typeof defaultValue !== 'string') {
    return fail(`${field}.defaultValue`, 'a string');
  }
  if (!ACTIONS.includes(action)) {
    return fail(`${field}.action`, "'accept', 'dismiss' or null");
  }
  return fields as unknown as DialogEvent;
}

function numbered(
  events: readonly RecordingEvent[],
  counts: Map<PageId, number>,
): readonly RecordingEvent[] {
  return events.map((event) => {
    if (event.kind === 'if') {
      return {
        ...event,
        then: numbered(event.then, counts),
        else: numbered(event.else, counts),
      };
    }
    if (event.kind !== 'dialog') return event;
    const count = (counts.get(event.pageId) ?? 0) + 1;
    counts.set(event.pageId, count);
    const stored: Partial<DialogEvent> = event;
    return {
      ...event,
      ordinal: stored.ordinal ?? count,
      defaultValue: stored.defaultValue ?? '',
    };
  });
}

/** An old file has no ordinal: it is the dialog's place among its page's. */
export function numberDialogs(
  events: readonly RecordingEvent[],
): readonly RecordingEvent[] {
  return numbered(events, new Map());
}
