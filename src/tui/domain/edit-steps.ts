import type { Recording } from '../../shared/domain/recording.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';

/** What the editor changes of a recording; every other field stays on disk. */
export type StepDraft = Pick<Recording, 'events' | 'durationMs'>;

type Events = StepDraft['events'];

/** The first step's pause counts from the start of the session. */
function offsetBefore(events: Events, index: number): number {
  return index <= 0 ? 0 : (events[index - 1]?.offsetMs ?? 0);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function withOffset(event: RecordingEvent, offsetMs: number): RecordingEvent {
  return { ...event, offsetMs };
}

function replaceAt(
  draft: StepDraft,
  index: number,
  event: RecordingEvent,
): StepDraft {
  const events = draft.events.map((current, at) =>
    at === index ? event : current,
  );
  return { ...draft, events };
}

/** How long the person waited before the step; never below zero. */
export function pauseBefore(events: Events, index: number): number {
  const event = events[index];
  if (event === undefined) return 0;
  return Math.max(0, event.offsetMs - offsetBefore(events, index));
}

/**
 * Every other step keeps its offset: the time before the deleted step was
 * usually the page loading, so the next step waits it out as recorded.
 */
export function deleteStep(draft: StepDraft, index: number): StepDraft {
  if (draft.events[index] === undefined) return draft;
  return { ...draft, events: draft.events.filter((_, at) => at !== index) };
}

/**
 * Swaps the step with its neighbour. Each keeps its own pause and the pair
 * ends where it ended, so no other step moves. The pause taken first is
 * clamped to the pair's span, so a file whose offsets decrease never gets an
 * offset before the step above the pair.
 */
export function moveStep(
  draft: StepDraft,
  index: number,
  delta: -1 | 1,
): StepDraft {
  const upper = delta < 0 ? index - 1 : index;
  const first = draft.events[upper];
  const second = draft.events[upper + 1];
  if (upper < 0 || first === undefined || second === undefined) return draft;
  const start = offsetBefore(draft.events, upper);
  const span = Math.max(0, second.offsetMs - start);
  const firstPause = clamp(first.offsetMs - start, 0, span);
  const events = [...draft.events];
  events[upper] = withOffset(second, second.offsetMs - firstPause);
  events[upper + 1] = withOffset(first, second.offsetMs);
  return { ...draft, events };
}

/**
 * Places the step `pauseMs` after the previous one and shifts every later
 * step and the duration by the same amount, so their pauses stay.
 */
export function setPause(
  draft: StepDraft,
  index: number,
  pauseMs: number,
): StepDraft {
  const event = draft.events[index];
  if (event === undefined) return draft;
  const shift = offsetBefore(draft.events, index) + pauseMs - event.offsetMs;
  if (shift === 0) return draft;
  const events = draft.events.map((current, at) =>
    at < index ? current : withOffset(current, current.offsetMs + shift),
  );
  const lastOffset = events.at(-1)?.offsetMs ?? 0;
  return { events, durationMs: Math.max(draft.durationMs + shift, lastOffset) };
}

/** The text a fill types; any other step is left alone. */
export function setFillText(
  draft: StepDraft,
  index: number,
  value: string,
): StepDraft {
  const event = draft.events[index];
  if (event?.kind !== 'fill' || event.value === value) return draft;
  return replaceAt(draft, index, { ...event, value });
}

/** The URL a `goto` loads or a `wait-for-url` waits for. */
export function setStepUrl(
  draft: StepDraft,
  index: number,
  url: string,
): StepDraft {
  const event = draft.events[index];
  const hasUrl = event?.kind === 'goto' || event?.kind === 'wait-for-url';
  if (!hasUrl || event.url === url) return draft;
  return replaceAt(draft, index, { ...event, url });
}
