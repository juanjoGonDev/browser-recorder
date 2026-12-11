import { MAX_BRANCH_DEPTH } from '../../shared/domain/condition.ts';
import {
  blockEndMs,
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';

export type Events = readonly RecordingEvent[];
export type IfStep = Extract<RecordingEvent, { kind: 'if' }>;
export type RepeatStep = Extract<RecordingEvent, { kind: 'repeat' }>;
/** A step that holds other steps: an `if`, or a `repeat` and its body. */
export type Host = IfStep | RepeatStep;
export type Branch = 'then' | 'else' | 'body';

export interface Parent {
  readonly place: Place;
  readonly host: Host;
  readonly branch: Branch;
}

/** Where a step sits: its list, its position there and the host around it. */
export interface Place {
  readonly siblings: Events;
  readonly position: number;
  readonly event: RecordingEvent;
  /** How many hosts enclose it. */
  readonly level: number;
  readonly parent: Parent | null;
}

export interface Moved {
  readonly events: Events;
  readonly moved: RecordingEvent;
}

type Scope = Pick<Place, 'level' | 'parent'>;
export type Span = readonly [start: number, count: number];

/** The list with `count` steps from `start` replaced by `items`. */
export function splice(
  list: Events,
  [start, count]: Span,
  items: Events,
): Events {
  return [...list.slice(0, start), ...items, ...list.slice(start + count)];
}

/** The lists a step holds, in run order. */
function branchesOf(
  event: RecordingEvent,
): readonly (readonly [Branch, Events])[] {
  if (event.kind === 'if')
    return [
      ['then', event.then],
      ['else', event.else],
    ];
  return event.kind === 'repeat' ? [['body', event.body]] : [];
}

function find(siblings: Events, wanted: number, scope: Scope): Place | null {
  let first = 0;
  for (const [position, event] of siblings.entries()) {
    const place: Place = { siblings, position, event, ...scope };
    if (wanted === first) return place;
    const size = flattenSteps([event]).length;
    if (wanted < first + size) return findInside(place, wanted - first - 1);
    first += size;
  }
  return null;
}

function findInside(place: Place, wanted: number): Place | null {
  let skipped = 0;
  for (const [branch, list] of branchesOf(place.event)) {
    const size = flattenSteps(list).length;
    if (wanted < skipped + size) {
      const host = place.event as Host;
      const scope = { level: place.level + 1, parent: { place, host, branch } };
      return find(list, wanted - skipped, scope);
    }
    skipped += size;
  }
  return null;
}

/** The place of the step numbered `index` in run order. */
export function locate(events: Events, index: number): Place | null {
  return index < 0 ? null : find(events, index, { level: 0, parent: null });
}

export function withBranch(host: Host, branch: Branch, list: Events): Host {
  if (host.kind === 'repeat') return { ...host, body: list };
  return branch === 'else' ? { ...host, else: list } : { ...host, then: list };
}

export function shiftBlock(event: RecordingEvent, ms: number): RecordingEvent {
  const offsetMs = event.offsetMs + ms;
  const shift = (step: RecordingEvent) => shiftBlock(step, ms);
  if (event.kind === 'if') {
    return {
      ...event,
      offsetMs,
      then: event.then.map(shift),
      else: event.else.map(shift),
    };
  }
  return event.kind === 'repeat'
    ? { ...event, offsetMs, body: event.body.map(shift) }
    : { ...event, offsetMs };
}

export function shiftFrom(list: Events, from: number, ms: number): Events {
  if (ms === 0) return list;
  return list.map((event, at) => (at < from ? event : shiftBlock(event, ms)));
}

/**
 * The whole tree with the list of `place` replaced. When shifting, the steps
 * after each enclosing host move by as much as the end of its block moved.
 */
export function climb(place: Place, list: Events, isShifting: boolean): Events {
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

/** How many hosts nest inside each other, the step itself included. */
export function nestingOf(event: RecordingEvent): number {
  if (event.kind !== 'if' && event.kind !== 'repeat') return 0;
  const inner = branchesOf(event).flatMap(([, list]) => list);
  return 1 + Math.max(0, ...inner.map(nestingOf));
}

export function fitsAt(level: number, events: Events): boolean {
  return level + Math.max(0, ...events.map(nestingOf)) <= MAX_BRANCH_DEPTH;
}

/** A pause counts from the previous step's block, else from its host. */
export function referenceMs(place: Place): number {
  const previous = place.siblings[place.position - 1];
  if (previous !== undefined) return blockEndMs(previous);
  return place.parent?.host.offsetMs ?? 0;
}

export function lastMs(events: Events): number {
  return Math.max(0, ...flattenSteps(events).map((step) => step.offsetMs));
}
