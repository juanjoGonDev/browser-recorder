import type { RecordingEvent, RecordingEventKind } from './recording-event.ts';

const FIRST_PAGE = 'page1';

const FOLLOW_UP_KINDS: ReadonlySet<RecordingEventKind> = new Set([
  'wait-for-url',
  'dialog',
  'set-input-files',
  // A condition only looks at the page; its window is its own wait.
  'if',
]);

/**
 * A follow-up only observes what an earlier action caused, so human timing
 * adds no pause before it. The first page exists before any step runs.
 */
export function isFollowUp(event: RecordingEvent): boolean {
  if (event.kind === 'page-opened') {
    return event.cause === 'action' || event.pageId === FIRST_PAGE;
  }
  return FOLLOW_UP_KINDS.has(event.kind);
}

const PASSIVE_KINDS: ReadonlySet<RecordingEventKind> = new Set([
  'scroll',
  'hover',
]);

/**
 * A passive step cannot start a main-frame navigation. It must not re-arm the
 * navigation log: a late page-initiated hop that already committed would then
 * be invisible to the wait that follows.
 */
export function isPassive(event: RecordingEvent): boolean {
  return PASSIVE_KINDS.has(event.kind);
}

/**
 * A step that arms the navigation log of its page: a later `wait-for-url` on
 * that page waits for a navigation this step caused. A page that is opened by
 * the step has no log yet, and follow-ups and passive steps arm nothing.
 */
export function armsNavigation(event: RecordingEvent): boolean {
  return (
    !isFollowUp(event) && !isPassive(event) && event.kind !== 'page-opened'
  );
}

/**
 * Every step in run order: an `if`, then its `then` steps, then its `else`
 * steps. A step's position here is its number in the script, the progress
 * markers, the CLI and the run log.
 */
export function flattenSteps(
  events: readonly RecordingEvent[],
): readonly RecordingEvent[] {
  return events.flatMap((event) =>
    event.kind === 'if'
      ? [event, ...flattenSteps(event.then), ...flattenSteps(event.else)]
      : [event],
  );
}

/** Whether any step, at any depth, is an `if`. */
export function containsCondition(events: readonly RecordingEvent[]): boolean {
  return events.some((event) => event.kind === 'if');
}
