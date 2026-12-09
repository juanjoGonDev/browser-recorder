import type {
  PageId,
  RecordingEvent,
  RecordingEventKind,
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
  readonly kind: 'before-open' | 'never-opened' | 'after-close' | 'no-opener';
}

interface TabSpan {
  readonly events: readonly RecordingEvent[];
  readonly openedAt: ReadonlyMap<PageId, number>;
  readonly closedAt: ReadonlyMap<PageId, number>;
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

function firstIndexes(
  events: readonly RecordingEvent[],
  kind: RecordingEvent['kind'],
): Map<PageId, number> {
  const indexes = new Map<PageId, number>();
  events.forEach((event, index) => {
    if (event.kind === kind && !indexes.has(event.pageId)) {
      indexes.set(event.pageId, index);
    }
  });
  return indexes;
}

function problemAt(
  event: RecordingEvent,
  index: number,
  span: TabSpan,
): PageOrderProblem | null {
  const { pageId } = event;
  const closedAt = span.closedAt.get(pageId);
  if (closedAt !== undefined && index > closedAt) {
    return { index, pageId, kind: 'after-close' };
  }
  if (!hasOpener(span.events, index)) {
    return { index, pageId, kind: 'no-opener' };
  }
  if (pageId === FIRST_PAGE) return null;
  const openedAt = span.openedAt.get(pageId);
  if (openedAt === undefined) return { index, pageId, kind: 'never-opened' };
  return index < openedAt ? { index, pageId, kind: 'before-open' } : null;
}

/** The first step whose tab is not open when it runs, or `null`. */
export function pageOrderProblem(
  events: readonly RecordingEvent[],
): PageOrderProblem | null {
  const span: TabSpan = {
    events,
    openedAt: firstIndexes(events, 'page-opened'),
    closedAt: firstIndexes(events, 'page-closed'),
  };
  for (const [index, event] of events.entries()) {
    const problem = problemAt(event, index, span);
    if (problem !== null) return problem;
  }
  return null;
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
  }
}
