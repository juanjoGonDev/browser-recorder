import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { isFollowUp, isPassive } from '../../shared/domain/step-kinds.ts';

const SEPARATED = 'would no longer follow the step that causes it.';
const NO_TRIGGER = 'none';

/** The steps that may have run last, as a whole or per tab, on some path. */
interface Triggers {
  readonly any: ReadonlySet<string>;
  readonly pages: ReadonlyMap<PageId, ReadonlySet<string>>;
}

interface Walk {
  readonly found: { index: number; key: string }[];
  /** How many times each trigger has been met, so equal steps stay apart. */
  readonly seen: Map<string, number>;
  index: number;
}

function withoutOffset(event: RecordingEvent): string {
  return JSON.stringify({ ...event, offsetMs: 0 });
}

function isTrigger(event: RecordingEvent): boolean {
  return event.kind !== 'if' && !isFollowUp(event) && !isPassive(event);
}

function union(
  first: ReadonlySet<string> | undefined,
  second: ReadonlySet<string> | undefined,
): ReadonlySet<string> {
  const none = new Set([NO_TRIGGER]);
  return new Set([...(first ?? none), ...(second ?? none)]);
}

/** After an `if` either branch may have run, so both ends are possible. */
function merged(first: Triggers, second: Triggers): Triggers {
  const pages = new Map<PageId, ReadonlySet<string>>();
  for (const page of [...first.pages.keys(), ...second.pages.keys()]) {
    pages.set(page, union(first.pages.get(page), second.pages.get(page)));
  }
  return { any: union(first.any, second.any), pages };
}

/** A wait follows its own tab, a popup its opener tab; the rest, any step. */
function triggersFor(event: RecordingEvent, triggers: Triggers): string[] {
  const page =
    event.kind === 'wait-for-url'
      ? event.pageId
      : event.kind === 'page-opened'
        ? event.openerPageId
        : null;
  const found = page === null ? triggers.any : triggers.pages.get(page);
  return [...(found ?? new Set([NO_TRIGGER]))].sort();
}

function identityOf(event: RecordingEvent, walk: Walk): string {
  const content = withoutOffset(event);
  const count = walk.seen.get(content) ?? 0;
  walk.seen.set(content, count + 1);
  return `${content}#${String(count)}`;
}

function step(event: RecordingEvent, triggers: Triggers, walk: Walk) {
  if (event.kind === 'if') {
    const then = visit(event.then, triggers, walk);
    return merged(then, visit(event.else, triggers, walk));
  }
  if (isFollowUp(event)) {
    const key = JSON.stringify([
      withoutOffset(event),
      triggersFor(event, triggers),
    ]);
    walk.found.push({ index: walk.index, key });
    return triggers;
  }
  if (!isTrigger(event)) return triggers;
  const only = new Set([identityOf(event, walk)]);
  return { any: only, pages: new Map(triggers.pages).set(event.pageId, only) };
}

function visit(
  events: readonly RecordingEvent[],
  start: Triggers,
  walk: Walk,
): Triggers {
  return events.reduce((triggers, event) => {
    walk.index += 1;
    return step(event, triggers, walk);
  }, start);
}

/** Each follow-up with the steps that may cause it, ignoring pauses. */
function attachments(events: readonly RecordingEvent[]) {
  const walk: Walk = { found: [], seen: new Map(), index: -1 };
  visit(events, { any: new Set([NO_TRIGGER]), pages: new Map() }, walk);
  return walk.found;
}

/**
 * The run-order number of the first follow-up (dialog, popup, file chooser,
 * wait) of `after` whose possible triggers differ from those it had in
 * `before`, or `null` when every follow-up still follows its own trigger.
 */
export function separatedFollowUp(
  before: readonly RecordingEvent[],
  after: readonly RecordingEvent[],
): number | null {
  const kept = new Map<string, number>();
  for (const { key } of attachments(before)) {
    kept.set(key, (kept.get(key) ?? 0) + 1);
  }
  for (const { index, key } of attachments(after)) {
    const left = kept.get(key) ?? 0;
    if (left === 0) return index;
    kept.set(key, left - 1);
  }
  return null;
}

export function describeSeparation(index: number): string {
  return `Step ${String(index + 1)} ${SEPARATED}`;
}
