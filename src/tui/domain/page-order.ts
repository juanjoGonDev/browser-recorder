import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';

/**
 * A step the generated script cannot run: its tab's variable is used before
 * the step that declares it, is never declared, or is already closed.
 */
export interface PageOrderProblem {
  readonly index: number;
  readonly pageId: PageId;
  readonly kind: 'before-open' | 'never-opened' | 'after-close';
}

interface TabSpan {
  readonly openedAt: ReadonlyMap<PageId, number>;
  readonly closedAt: ReadonlyMap<PageId, number>;
}

/** The first tab exists before any step, so it needs no opening step. */
const FIRST_PAGE: PageId = 'page1';
const PAGE_PREFIX = 'page';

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
  }
}
