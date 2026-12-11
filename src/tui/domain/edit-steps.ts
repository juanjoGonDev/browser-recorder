import {
  MAX_BRANCH_DEPTH,
  type Condition,
} from '../../shared/domain/condition.ts';
import type { Recording } from '../../shared/domain/recording.ts';
import {
  blockEndMs,
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { isFollowUp } from '../../shared/domain/step-kinds.ts';

/** What the editor changes of a recording; every other field stays on disk. */
export type StepDraft = Pick<Recording, 'events' | 'durationMs'> &
  Required<Pick<Recording, 'inputs'>>;

/** A changed draft and the run-order number of the step to select. */
export interface TreeEdit {
  readonly draft: StepDraft;
  readonly selected: number;
}

type Events = StepDraft['events'];
type IfStep = Extract<RecordingEvent, { kind: 'if' }>;
type Branch = 'then' | 'else';

interface Parent {
  readonly place: Place;
  readonly host: IfStep;
  readonly branch: Branch;
}

/** Where a step sits: its list, its position there and the `if` around it. */
interface Place {
  readonly siblings: Events;
  readonly position: number;
  readonly event: RecordingEvent;
  /** How many `if` steps enclose it. */
  readonly level: number;
  readonly parent: Parent | null;
}

interface Moved {
  readonly events: Events;
  readonly moved: RecordingEvent;
}

type Scope = Pick<Place, 'level' | 'parent'>;
type Span = readonly [start: number, count: number];

/** The list with `count` steps from `start` replaced by `items`. */
function splice(list: Events, [start, count]: Span, items: Events): Events {
  return [...list.slice(0, start), ...items, ...list.slice(start + count)];
}

function find(siblings: Events, wanted: number, scope: Scope): Place | null {
  let first = 0;
  for (const [position, event] of siblings.entries()) {
    const place: Place = { siblings, position, event, ...scope };
    if (wanted === first) return place;
    const size = flattenSteps([event]).length;
    if (event.kind === 'if' && wanted < first + size) {
      return findInIf(event, wanted - first - 1, place);
    }
    first += size;
  }
  return null;
}

function findInIf(host: IfStep, wanted: number, place: Place): Place | null {
  const thenSize = flattenSteps(host.then).length;
  const branch: Branch = wanted < thenSize ? 'then' : 'else';
  const scope = { level: place.level + 1, parent: { place, host, branch } };
  return branch === 'then'
    ? find(host.then, wanted, scope)
    : find(host.else, wanted - thenSize, scope);
}

/** The place of the step numbered `index` in run order. */
function locate(events: Events, index: number): Place | null {
  return index < 0 ? null : find(events, index, { level: 0, parent: null });
}

function withBranch(host: IfStep, branch: Branch, list: Events): IfStep {
  return branch === 'then' ? { ...host, then: list } : { ...host, else: list };
}

function shiftBlock(event: RecordingEvent, ms: number): RecordingEvent {
  const offsetMs = event.offsetMs + ms;
  if (event.kind !== 'if') return { ...event, offsetMs };
  const shift = (step: RecordingEvent) => shiftBlock(step, ms);
  return {
    ...event,
    offsetMs,
    then: event.then.map(shift),
    else: event.else.map(shift),
  };
}

function shiftFrom(list: Events, from: number, ms: number): Events {
  if (ms === 0) return list;
  return list.map((event, at) => (at < from ? event : shiftBlock(event, ms)));
}

/**
 * The whole tree with the list of `place` replaced. When shifting, the steps
 * after each enclosing `if` move by as much as the end of its block moved.
 */
function climb(place: Place, list: Events, isShifting: boolean): Events {
  const { parent } = place;
  if (parent === null) return list;
  const updated = withBranch(parent.host, parent.branch, list);
  const shiftMs = isShifting
    ? blockEndMs(updated) - blockEndMs(parent.host)
    : 0;
  const { siblings, position } = parent.place;
  const replaced = splice(siblings, [position, 1], [updated]);
  const shifted = shiftFrom(replaced, position + 1, shiftMs);
  return climb(parent.place, shifted, isShifting);
}

/** How many `if` steps nest inside each other, the step itself included. */
function nestingOf(event: RecordingEvent): number {
  if (event.kind !== 'if') return 0;
  return 1 + Math.max(0, ...[...event.then, ...event.else].map(nestingOf));
}

function fitsAt(level: number, events: Events): boolean {
  return level + Math.max(0, ...events.map(nestingOf)) <= MAX_BRANCH_DEPTH;
}

/** A pause counts from the previous step's block, else from the `if`. */
function referenceMs(place: Place): number {
  const previous = place.siblings[place.position - 1];
  if (previous !== undefined) return blockEndMs(previous);
  return place.parent?.host.offsetMs ?? 0;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function lastMs(events: Events): number {
  return Math.max(0, ...flattenSteps(events).map((step) => step.offsetMs));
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

/** Down enters at the top of `then`; up at the bottom of the last branch. */
function enter(place: Place, host: IfStep, delta: -1 | 1): Moved | null {
  const { event, siblings, position } = place;
  if (!fitsAt(place.level + 1, [event])) return null;
  let entered = withBranch(host, 'else', [...host.else, event]);
  if (delta > 0) entered = withBranch(host, 'then', [event, ...host.then]);
  else if (host.else.length === 0) {
    entered = withBranch(host, 'then', [...host.then, event]);
  }
  const list = siblings.flatMap((step, at) => {
    if (at === position) return [];
    return at === position + delta ? [entered] : [step];
  });
  return { events: climb(place, list, false), moved: event };
}

/** `then` sends to the top of `else`, `else` to the bottom of `then`. */
function crossed(place: Place, parent: Parent): Moved {
  const { host, branch } = parent;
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
  const isCrossing = delta > 0 === (parent.branch === 'then');
  if (isCrossing) return crossed(place, parent);
  const rest = splice(place.siblings, [place.position, 1], []);
  const updated = withBranch(parent.host, parent.branch, rest);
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
  if (neighbour.kind === 'if') {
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
  if (place?.parent == null) return null;
  return edited(draft, crossed(place, place.parent));
}

/** Wraps the step and the follow-ups after it in an `if` at its offset. */
export function wrapStep(
  draft: StepDraft,
  index: number,
  condition: Condition,
): TreeEdit | null {
  const place = locate(draft.events, index);
  if (place === null) return null;
  const { siblings, position, event } = place;
  const after = siblings.slice(position + 1);
  const end = after.findIndex(
    (step) => !isFollowUp(step) || step.kind === 'if',
  );
  const wrapped = [event, ...after.slice(0, end < 0 ? after.length : end)];
  if (!fitsAt(place.level + 1, wrapped)) return null;
  const { offsetMs, pageId } = event;
  const moved: IfStep = {
    kind: 'if',
    offsetMs,
    pageId,
    condition,
    then: wrapped,
    else: [],
  };
  const list = splice(siblings, [position, wrapped.length], [moved]);
  return edited(draft, { events: climb(place, list, false), moved });
}

/** Its `then` steps, then its `else` steps, take the place of the `if`. */
export function unwrapStep(draft: StepDraft, index: number): TreeEdit | null {
  const place = locate(draft.events, index);
  if (place?.event.kind !== 'if') return null;
  const inner = [...place.event.then, ...place.event.else];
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
