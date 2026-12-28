import type { RecordingEvent, RecordingEventKind } from './recording-event.ts';

const FIRST_PAGE = 'page1';

const FOLLOW_UP_KINDS: ReadonlySet<RecordingEventKind> = new Set([
  'wait-for-url',
  'dialog',
  'set-input-files',
  // A condition only looks at the page; its window is its own wait.
  'if',
  'repeat',
  'assert',
  'extract',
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

/** Steps that change the set of tabs or wait for the page's own prompts. */
const BODY_FORBIDDEN_KINDS: ReadonlySet<RecordingEventKind> = new Set([
  'page-opened',
  'page-closed',
  'dialog',
  'set-input-files',
  'repeat',
]);

/** Whether a repeat body may hold a step of this kind: the parser's rule. */
export function canRepeat(kind: RecordingEventKind): boolean {
  return !BODY_FORBIDDEN_KINDS.has(kind);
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
