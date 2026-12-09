import {
  flattenSteps,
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
  /** Every step in run order, for the opener check. */
  readonly flat: readonly RecordingEvent[];
  readonly opened: ReadonlySet<PageId>;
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

function problemAt(
  event: RecordingEvent,
  index: number,
  context: { readonly tabs: Tabs; readonly run: Run },
): PageOrderProblem | null {
  const { pageId } = event;
  const { tabs, run } = context;
  if (tabs.closed.has(pageId)) return { index, pageId, kind: 'after-close' };
  if (!hasOpener(run.flat, index)) return { index, pageId, kind: 'no-opener' };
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
  const flat = flattenSteps(events);
  const opened = new Set(
    flat.filter((step) => step.kind === 'page-opened').map((s) => s.pageId),
  );
  const run: Run = { flat, opened };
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
