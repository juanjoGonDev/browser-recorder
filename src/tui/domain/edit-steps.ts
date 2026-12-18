import type { Condition } from '../../shared/domain/condition.ts';
import type { Recording } from '../../shared/domain/recording.ts';
import {
  blockEndMs,
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { canRepeat, isFollowUp } from '../../shared/domain/step-kinds.ts';
import {
  climb,
  fitsAt,
  lastMs,
  locate,
  referenceMs,
  shiftBlock,
  shiftFrom,
  splice,
  withBranch,
  type Events,
  type Host,
  type IfStep,
  type Moved,
  type Parent,
  type Place,
} from './step-tree.ts';

/** What the editor changes of a recording; every other field stays on disk. */
export type StepDraft = Pick<Recording, 'events' | 'durationMs'> &
  Required<Pick<Recording, 'inputs'>>;

/** A changed draft and the run-order number of the step to select. */
export interface TreeEdit {
  readonly draft: StepDraft;
  readonly selected: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function edited(draft: StepDraft, result: Moved | null): TreeEdit | null {
  if (result === null) return null;
  const selected = flattenSteps(result.events).indexOf(result.moved);
  return { draft: { ...draft, events: result.events }, selected };
}

/** The step numbered `index` in run order. */
export function stepAt(
  events: Events,
  index: number,
): RecordingEvent | undefined {
  return flattenSteps(events)[index];
}

/** How long the person waited before the step; never below zero. */
export function pauseBefore(events: Events, index: number): number {
  const place = locate(events, index);
  if (place === null) return 0;
  return Math.max(0, place.event.offsetMs - referenceMs(place));
}

/** The step a pause counts from, or `null` for the start of the session. */
export function pauseReference(
  events: Events,
  index: number,
): RecordingEvent | null {
  const place = locate(events, index);
  if (place === null) return null;
  return place.siblings[place.position - 1] ?? place.parent?.host ?? null;
}

/**
 * Every other step keeps its offset: the time before the deleted step was
 * usually the page loading, so the next step waits it out as recorded. An
 * `if` goes with every step inside it.
 */
export function deleteStep(draft: StepDraft, index: number): StepDraft {
  const place = locate(draft.events, index);
  if (place === null) return draft;
  const list = splice(place.siblings, [place.position, 1], []);
  return { ...draft, events: climb(place, list, false) };
}

/**
 * Swaps the step with its neighbour, an `if` as one block. Each keeps its own
 * pause and the pair ends where it ended, so no other step moves. The pause
 * taken first is clamped to the pair's span, so a file whose offsets
 * decrease never gets an offset before the step above the pair.
 */
function swap(place: Place, delta: -1 | 1): Moved | null {
  const upper = delta < 0 ? place.position - 1 : place.position;
  const [first, second] = place.siblings.slice(upper, upper + 2);
  if (first === undefined || second === undefined) return null;
  const start = referenceMs({ ...place, position: upper, event: first });
  const end = blockEndMs(second);
  const firstLength = blockEndMs(first) - first.offsetMs;
  const lengths = firstLength + end - second.offsetMs;
  const span = Math.max(0, end - lengths - start);
  const firstPause = clamp(first.offsetMs - start, 0, span);
  const raised = shiftBlock(
    second,
    end - lengths - firstPause - second.offsetMs,
  );
  const lowered = shiftBlock(first, end - firstLength - first.offsetMs);
  const list = splice(place.siblings, [upper, 2], [raised, lowered]);
  const moved = place.event === first ? lowered : raised;
  return { events: climb(place, list, false), moved };
}

function enteredHost(host: Host, event: RecordingEvent, delta: -1 | 1): Host {
  if (host.kind === 'repeat') {
    const body = delta > 0 ? [event, ...host.body] : [...host.body, event];
    return withBranch(host, 'body', body);
  }
  if (delta > 0) return withBranch(host, 'then', [event, ...host.then]);
  const branch = host.else.length === 0 ? 'then' : 'else';
  const list = branch === 'then' ? host.then : host.else;
  return withBranch(host, branch, [...list, event]);
}

/** Down enters at the top of `then`; up at the bottom of the last branch. */
function enter(place: Place, host: Host, delta: -1 | 1): Moved | null {
  const { event, siblings, position } = place;
  if (!fitsAt(place.level + 1, [event])) return null;
  if (host.kind === 'repeat' && !canRepeat(event.kind)) return null;
  const entered = enteredHost(host, event, delta);
  const list = siblings.flatMap((step, at) => {
    if (at === position) return [];
    return at === position + delta ? [entered] : [step];
  });
  return { events: climb(place, list, false), moved: event };
}

/** `then` sends to the top of `else`, `else` to the bottom of `then`. */
function crossed(place: Place, parent: Parent, host: IfStep): Moved {
  const { branch } = parent;
  const rest = splice(place.siblings, [place.position, 1], []);
  const updated =
    branch === 'then'
      ? { ...host, then: rest, else: [place.event, ...host.else] }
      : { ...host, then: [...host.then, place.event], else: rest };
  const { siblings, position } = parent.place;
  const list = splice(siblings, [position, 1], [updated]);
  return { events: climb(parent.place, list, false), moved: place.event };
}

/** Past the edge of its branch a step crosses over or leaves the `if`. */
function leave(place: Place, delta: -1 | 1): Moved | null {
  const { parent, event } = place;
  if (parent === null) return null;
  const { host } = parent;
  const isCrossing = delta > 0 === (parent.branch === 'then');
  if (host.kind === 'if' && isCrossing) return crossed(place, parent, host);
  const rest = splice(place.siblings, [place.position, 1], []);
  const updated = withBranch(host, parent.branch, rest);
  const pair = delta > 0 ? [updated, event] : [event, updated];
  const { siblings, position } = parent.place;
  const list = splice(siblings, [position, 1], pair);
  return { events: climb(parent.place, list, false), moved: event };
}

/**
 * Moves the step one slot: a swap inside its list, into a neighbouring `if`,
 * across to the other branch or out of its `if`. Only a swap changes offsets.
 */
export function moveStep(
  draft: StepDraft,
  index: number,
  delta: -1 | 1,
): TreeEdit | null {
  const place = locate(draft.events, index);
  if (place === null) return null;
  const neighbour = place.siblings[place.position + delta];
  if (neighbour === undefined) return edited(draft, leave(place, delta));
  if (neighbour.kind === 'if' || neighbour.kind === 'repeat') {
    return edited(draft, enter(place, neighbour, delta));
  }
  return edited(draft, swap(place, delta));
}

/** Sends a step of a branch to the near end of the other branch. */
export function sendToOtherBranch(
  draft: StepDraft,
  index: number,
): TreeEdit | null {
  const place = locate(draft.events, index);
  const host = place?.parent?.host;
  if (place?.parent == null || host?.kind !== 'if') return null;
  return edited(draft, crossed(place, place.parent, host));
}

/** Builds the host that takes the wrapped steps, at the first one's offset. */
export type HostBuilder = (
  wrapped: Events,
  first: RecordingEvent,
) => Host | string;

/** The step and the follow-ups after it, wrapped in the host `build` makes. */
export function wrapBlock(
  draft: StepDraft,
  index: number,
  build: HostBuilder,
): TreeEdit | string | null {
  const place = locate(draft.events, index);
  if (place === null) return null;
  const { siblings, position, event } = place;
  const after = siblings.slice(position + 1);
  const end = after.findIndex(
    (step) => !isFollowUp(step) || step.kind === 'if',
  );
  const wrapped = [event, ...after.slice(0, end < 0 ? after.length : end)];
  if (!fitsAt(place.level + 1, wrapped)) return null;
  const moved = build(wrapped, event);
  if (typeof moved === 'string') return moved;
  const list = splice(siblings, [position, wrapped.length], [moved]);
  return edited(draft, { events: climb(place, list, false), moved });
}

/** Wraps the step and the follow-ups after it in an `if` at its offset. */
export function wrapStep(
  draft: StepDraft,
  index: number,
  condition: Condition,
): TreeEdit | null {
  const wrapped = wrapBlock(draft, index, (steps, { offsetMs, pageId }) => ({
    kind: 'if',
    offsetMs,
    pageId,
    condition,
    then: steps,
    else: [],
  }));
  return typeof wrapped === 'string' ? null : wrapped;
}

/** Its steps take the place of the `if` or `repeat`, `then` before `else`. */
export function unwrapStep(draft: StepDraft, index: number): TreeEdit | null {
  const place = locate(draft.events, index);
  const host = place?.event;
  if (place === null || (host?.kind !== 'if' && host?.kind !== 'repeat')) {
    return null;
  }
  const inner = host.kind === 'if' ? [...host.then, ...host.else] : host.body;
  const list = splice(place.siblings, [place.position, 1], inner);
  const events = climb(place, list, false);
  return { draft: { ...draft, events }, selected: index };
}

/**
 * Places the step `pauseMs` after the step it counts from and shifts every
 * step after it, as a linear recording would, so their pauses stay.
 */
export function setPause(
  draft: StepDraft,
  index: number,
  pauseMs: number,
): StepDraft {
  const place = locate(draft.events, index);
  if (place === null) return draft;
  const shift = referenceMs(place) + pauseMs - place.event.offsetMs;
  if (shift === 0) return draft;
  const list = shiftFrom(place.siblings, place.position, shift);
  const events = climb(place, list, true);
  const end = lastMs(events);
  const durationMs = draft.durationMs + end - lastMs(draft.events);
  return { ...draft, events, durationMs: Math.max(durationMs, end) };
}

/** The step numbered `index` replaced; nothing else changes. */
export function replaceStep(
  draft: StepDraft,
  index: number,
  event: RecordingEvent,
): StepDraft {
  const place = locate(draft.events, index);
  if (place === null) return draft;
  const list = splice(place.siblings, [place.position, 1], [event]);
  return { ...draft, events: climb(place, list, false) };
}

/** The text a fill types; any other step is left alone. */
export function setFillText(
  draft: StepDraft,
  index: number,
  value: string,
): StepDraft {
  const event = stepAt(draft.events, index);
  if (event?.kind !== 'fill' || event.value === value) return draft;
  return replaceStep(draft, index, { ...event, value });
}

/** The URL a `goto` loads or a `wait-for-url` waits for. */
export function setStepUrl(
  draft: StepDraft,
  index: number,
  url: string,
): StepDraft {
  const event = stepAt(draft.events, index);
  const hasUrl = event?.kind === 'goto' || event?.kind === 'wait-for-url';
  if (!hasUrl || event.url === url) return draft;
  return replaceStep(draft, index, { ...event, url });
}
