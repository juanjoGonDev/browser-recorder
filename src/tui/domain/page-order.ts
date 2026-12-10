import {
  type PageId,
  type RecordingEvent,
  type RecordingEventKind,
} from '../../shared/domain/recording-event.ts';
import { isFollowUp, isPassive } from '../../shared/domain/step-kinds.ts';

/**
 * A step the generated script cannot run: its tab's variable is used before
 * the step that declares it, is never declared, or is already closed; or a
 * tab an action opens has no action before it to open it, so the replay
 * waits for a tab that never comes.
 */
export interface PageOrderProblem {
  readonly index: number;
  readonly pageId: PageId;
  readonly kind:
    'before-open' | 'never-opened' | 'after-close' | 'no-opener' | 'one-branch';
}

/** The tabs as a step finds them. */
interface Tabs {
  readonly open: ReadonlySet<PageId>;
  readonly closed: ReadonlySet<PageId>;
  /** Opened by only one branch of an earlier `if`. */
  readonly partly: ReadonlySet<PageId>;
}

interface Run {
  /** Every step in run order with its own path, for the opener check. */
  readonly paths: readonly PathStep[];
  readonly opened: ReadonlySet<PageId>;
}

/** A step, its number in run order and what can run before it on its path. */
export interface PathStep {
  readonly event: RecordingEvent;
  readonly index: number;
  readonly before: readonly RecordingEvent[];
}

/** The first tab exists before any step, so it needs no opening step. */
const FIRST_PAGE: PageId = 'page1';
const PAGE_PREFIX = 'page';
/** Steps that load, move through or close pages, but never open a popup. */
const OPENS_NO_TAB: ReadonlySet<RecordingEventKind> = new Set([
  'goto',
  'reload',
  'go-back',
  'go-forward',
  'page-opened',
  'page-closed',
]);

/**
 * Every step in run order with the steps that can run before it. A branch
 * never sees its sibling branch; a step after an `if` sees both, as either may
 * have run.
 */
export function stepsOnPath(
  events: readonly RecordingEvent[],
): readonly PathStep[] {
  const steps: PathStep[] = [];
  const walk = (
    list: readonly RecordingEvent[],
    start: readonly RecordingEvent[],
  ): readonly RecordingEvent[] =>
    list.reduce((seen, event) => {
      steps.push({ event, index: steps.length, before: seen });
      const withEvent = [...seen, event];
      if (event.kind !== 'if') return withEvent;
      const afterThen = walk(event.then, withEvent);
      const afterElse = walk(event.else, withEvent);
      return [...afterThen, ...afterElse.slice(withEvent.length)];
    }, start);
  walk(events, []);
  return steps;
}

/**
 * False for a tab an action opens (`rt.nextPage()` in the script) when the
 * nearest earlier acting step on its opener tab cannot open one. Follow-ups
 * and passive steps are skipped, as the recorder put them after the action.
 */
export function hasOpener(
  events: readonly RecordingEvent[],
  index: number,
): boolean {
  const event = events[index];
  if (event?.kind !== 'page-opened' || event.cause !== 'action') return true;
  if (event.pageId === FIRST_PAGE) return true;
  const opener = event.openerPageId;
  const nearest = events
    .slice(0, index)
    .filter((step) => !isFollowUp(step) && !isPassive(step))
    .filter((step) => opener === null || step.pageId === opener)
    .at(-1);
  return nearest !== undefined && !OPENS_NO_TAB.has(nearest.kind);
}

function hasOpenerOnPath(step: PathStep | undefined): boolean {
  if (step === undefined) return true;
  return hasOpener([...step.before, step.event], step.before.length);
}

function problemAt(
  event: RecordingEvent,
  index: number,
  context: { readonly tabs: Tabs; readonly run: Run },
): PageOrderProblem | null {
  const { pageId } = event;
  const { tabs, run } = context;
  if (tabs.closed.has(pageId)) return { index, pageId, kind: 'after-close' };
  if (!hasOpenerOnPath(run.paths[index])) {
    return { index, pageId, kind: 'no-opener' };
  }
  if (tabs.open.has(pageId) || event.kind === 'page-opened') return null;
  if (tabs.partly.has(pageId)) return { index, pageId, kind: 'one-branch' };
  const kind = run.opened.has(pageId) ? 'before-open' : 'never-opened';
  return { index, pageId, kind };
}

function afterStep(event: RecordingEvent, tabs: Tabs): Tabs {
  const add = (set: ReadonlySet<PageId>) => new Set([...set, event.pageId]);
  if (event.kind === 'page-opened') return { ...tabs, open: add(tabs.open) };
  if (event.kind === 'page-closed')
    return { ...tabs, closed: add(tabs.closed) };
  return tabs;
}

/**
 * After an `if` a tab is open only when both branches leave it open, and
 * closed when either closes it.
 */
function joined(first: Tabs, second: Tabs): Tabs {
  const open = [...first.open].filter((page) => second.open.has(page));
  const either = [...first.open, ...second.open];
  const partly = either.filter((page) => !open.includes(page));
  return {
    open: new Set(open),
    closed: new Set([...first.closed, ...second.closed]),
    partly: new Set([...first.partly, ...second.partly, ...partly]),
  };
}

/** The first step whose tab is not open when it runs, or `null`. */
export function pageOrderProblem(
  events: readonly RecordingEvent[],
): PageOrderProblem | null {
  const paths = stepsOnPath(events);
  const opened = new Set(
    paths
      .filter(({ event }) => event.kind === 'page-opened')
      .map(({ event }) => event.pageId),
  );
  const run: Run = { paths, opened };
  let index = 0;
  let found: PageOrderProblem | null = null;
  const visit = (list: readonly RecordingEvent[], start: Tabs): Tabs =>
    list.reduce((tabs, event) => {
      found ??= problemAt(event, index, { tabs, run });
      index += 1;
      const after = afterStep(event, tabs);
      if (event.kind !== 'if') return after;
      return joined(visit(event.then, after), visit(event.else, after));
    }, start);
  const first = new Set([FIRST_PAGE]);
  visit(events, { open: first, closed: new Set(), partly: new Set() });
  return found;
}

/** `tab 2` for `page2`: the name the editor shows a page by. */
export function tabLabel(pageId: PageId): string {
  return `tab ${pageId.slice(PAGE_PREFIX.length)}`;
}

export function describePageProblem(problem: PageOrderProblem): string {
  const step = `Step ${String(problem.index + 1)}`;
  const tab = tabLabel(problem.pageId);
  switch (problem.kind) {
    case 'before-open':
      return `${step} would run on ${tab} before the step that opens it.`;
    case 'never-opened':
      return `${step} would run on ${tab}, which no step opens.`;
    case 'after-close':
      return `${step} would run on ${tab} after the step that closes it.`;
    case 'no-opener':
      return `${step} would wait for ${tab} to open with no earlier action to open it.`;
    case 'one-branch':
      return `${step} would run on ${tab}, which only one branch of an if opens.`;
  }
}

const SEPARATED = 'would no longer follow the step that causes it.';

function withoutOffset(event: RecordingEvent): string {
  return JSON.stringify({ ...event, offsetMs: 0 });
}

/** Each follow-up with the step it follows, ignoring pauses. */
function attachments(events: readonly RecordingEvent[]) {
  return stepsOnPath(events)
    .filter(({ event }) => isFollowUp(event) && event.kind !== 'if')
    .map(({ event, index, before }) => {
      const trigger = before
        .filter((step) => !isFollowUp(step) && !isPassive(step))
        .at(-1);
      const key = [event, trigger].map((step) =>
        step === undefined ? null : withoutOffset(step),
      );
      return { index, key: JSON.stringify(key) };
    });
}

/**
 * The run-order number of the first follow-up (dialog, popup, file chooser,
 * wait) of `after` that follows a different step than it did in `before`, or
 * `null` when every follow-up still follows its own trigger.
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
