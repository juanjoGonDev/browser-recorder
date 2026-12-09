import { classifyPageOpenCause } from '../domain/classify-navigation.ts';
import {
  closePage,
  hasOpenPages,
  registerPage,
} from '../domain/page-registry.ts';
import {
  dialogToEvent,
  domSignalToEvent,
} from '../domain/to-recording-event.ts';
import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { NavigationType, PageSignal } from './ports/browser-launcher.ts';
import {
  isOpeningNavigation,
  isTraversalOrReload,
  isUnexplainedSameUrlChange,
  preservesPendingNavigationTrigger,
} from './replay-history-events.ts';
import type { PendingTriggerContext } from './replay-history-events.ts';
import type {
  DialogAnswerInput,
  PageNavigation,
  Timeline,
} from './session-timeline-state.ts';
import {
  NO_NAVIGATION,
  navigationEvents,
  offsetFor,
  pageNavigationAfterSignal,
  withEvents,
} from './session-timeline-state.ts';
export type { DialogAnswerInput, Timeline } from './session-timeline-state.ts';
export {
  createTimeline,
  offsetFor,
  withEvents,
} from './session-timeline-state.ts';
export { pageStatesOf } from './session-timeline-state.ts';

type DomSignal = Extract<PageSignal, { kind: 'dom' }>;
type NavigationSignal = Extract<PageSignal, { kind: 'navigation' }>;
type PageOpenedSignal = Extract<PageSignal, { kind: 'page-opened' }>;

/** Pointer travel and scrolling never cause a navigation by themselves. */
const PASSIVE_KINDS: ReadonlySet<string> = new Set(['hover', 'scroll']);

export function isPassiveSignal(signal: PageSignal): boolean {
  return signal.kind === 'dom' && PASSIVE_KINDS.has(signal.payload.kind);
}

function withoutPendingTrigger(
  timeline: Timeline,
  pageId: PageId,
): ReadonlySet<PageId> {
  if (!timeline.pendingPausedNavigationTriggers.has(pageId)) {
    return timeline.pendingPausedNavigationTriggers;
  }
  const pending = new Set(timeline.pendingPausedNavigationTriggers);
  pending.delete(pageId);
  return pending;
}

function withPageAction(
  timeline: Timeline,
  signal: DomSignal,
): ReadonlyMap<PageId, PageNavigation> {
  const page = timeline.navigation.get(signal.pageId) ?? NO_NAVIGATION;
  return new Map(timeline.navigation).set(signal.pageId, {
    ...page,
    lastActionAtMs: signal.receivedAt,
  });
}

function applyDom(timeline: Timeline, signal: DomSignal): Timeline {
  const offsetMs = offsetFor(timeline, signal.receivedAt, signal.payload.ageMs);
  const event = domSignalToEvent(signal, offsetMs);
  const isAction = !isPassiveSignal(signal);
  const lastActionAtMs = isAction ? signal.receivedAt : timeline.lastActionAtMs;
  const next = {
    ...timeline,
    lastActionAtMs,
    navigation: isAction
      ? withPageAction(timeline, signal)
      : timeline.navigation,
  };
  return event === null ? next : withEvents(next, [event]);
}

/** A navigation unrelated to a pending paused action must not consume it. */
export function isUnrelatedToPausedTrigger(
  timeline: Timeline,
  signal: NavigationSignal,
  previous: PageNavigation | undefined,
): boolean {
  return preservesPendingNavigationTrigger(
    pendingContextOf(timeline, signal, previous ?? NO_NAVIGATION),
  );
}

function pendingContextOf(
  timeline: Timeline,
  signal: NavigationSignal,
  page: PageNavigation,
): PendingTriggerContext {
  return {
    navigation: {
      navigationType: signal.navigationType,
      url: signal.url,
      entryIndex: signal.entryIndex,
      nowMs: signal.receivedAt,
      isPageInitiated: signal.isPageInitiated,
    },
    history: {
      lastActionAtMs: timeline.lastActionAtMs,
      lastPageActionAtMs: page.lastActionAtMs,
      lastNavigationAtMs: page.lastNavigationAtMs,
      currentUrl: page.url,
      previousEntryIndex: page.entryIndex,
    },
    isPaused: timeline.pause !== null,
    resumedAtMs: timeline.resumedAtMs,
    hasPendingTrigger:
      timeline.pause === null &&
      timeline.pendingPausedNavigationTriggers.has(signal.pageId),
  };
}

/**
 * Chromium keeps at most this many history entries; a push at the cap drops
 * the oldest one and commits at the same last index.
 */
const MAX_HISTORY_ENTRIES = 50;

/**
 * Chromium's location.replace commits a new entry ID at the same index, so
 * only the unchanged index tells it apart from a push, below the cap.
 */
function replayNavigationTypeOf(
  signal: NavigationSignal,
  previous: PageNavigation,
): NavigationType {
  const isReplacement =
    !isTraversalOrReload(signal) &&
    signal.entryIndex !== null &&
    signal.entryIndex < MAX_HISTORY_ENTRIES - 1 &&
    signal.entryIndex === previous.entryIndex;
  return isReplacement ? 'replace' : signal.navigationType;
}

function pendingTriggersAfter(
  timeline: Timeline,
  signal: NavigationSignal,
  previous: PageNavigation,
): ReadonlySet<PageId> {
  return isUnrelatedToPausedTrigger(timeline, signal, previous)
    ? timeline.pendingPausedNavigationTriggers
    : withoutPendingTrigger(timeline, signal.pageId);
}

function applyNavigation(
  timeline: Timeline,
  signal: NavigationSignal,
): Timeline {
  const previous = timeline.navigation.get(signal.pageId) ?? NO_NAVIGATION;
  const events = navigationEvents(timeline, signal, previous);
  const replayNavigationType = replayNavigationTypeOf(signal, previous);
  const current = pageNavigationAfterSignal({
    previous,
    signal,
    events,
    isPaused: timeline.pause !== null,
    isOpeningUrl: isOpeningNavigation({
      navigationType: signal.navigationType,
      url: signal.url,
      openedUrl: previous.openedUrl,
    }),
    isUnexplainedSameUrlChange: isUnexplainedSameUrlChange(
      pendingContextOf(timeline, signal, previous),
    ),
    replayNavigationType,
  });
  const next = {
    ...timeline,
    navigation: new Map(timeline.navigation).set(signal.pageId, current),
    pendingPausedNavigationTriggers: pendingTriggersAfter(
      timeline,
      signal,
      previous,
    ),
  };
  const isWaitedReload =
    signal.navigationType === 'reload' &&
    events.some((event) => event.kind === 'wait-for-url');
  return withEvents(next, events, {
    ...(isWaitedReload ? { reloadedPageId: signal.pageId } : {}),
    navigationType: replayNavigationType,
  });
}

function applyPageOpened(
  timeline: Timeline,
  signal: PageOpenedSignal,
): Timeline {
  const cause = pageOpenCause(timeline, signal);
  const event: RecordingEvent = {
    kind: 'page-opened',
    offsetMs: offsetFor(timeline, signal.receivedAt, 0),
    pageId: signal.pageId,
    openerPageId: signal.openerPageId,
    cause,
    url: signal.url,
  };
  const opened: PageNavigation = {
    ...NO_NAVIGATION,
    openedUrl: signal.url,
    wasOpenedByAction: cause === 'action',
    openingCause: cause,
    openingUrl: signal.url,
    actionOpenedEntry: null,
  };
  const navigation = new Map(timeline.navigation).set(signal.pageId, opened);
  const pages = registerPage(
    timeline.pages,
    signal.pageId,
    signal.openerPageId,
  );
  return withEvents({ ...timeline, pages, navigation }, [event]);
}

function pageOpenCause(
  timeline: Timeline,
  signal: PageOpenedSignal,
): 'action' | 'user' {
  const opener = signal.openerPageId;
  const pending = timeline.pendingPausedNavigationTriggers;
  const triggered = timeline.pause?.triggeredPageIds ?? new Set<PageId>();
  // An opener that closed at once is unknown, so any recorded action or
  // paused trigger may have opened the popup.
  const hasUnrecordedAction =
    opener === null
      ? triggered.size + pending.size > 0
      : triggered.has(opener) || pending.has(opener);
  return classifyPageOpenCauseForOpener({
    lastActionAtMs:
      opener === null
        ? timeline.lastActionAtMs
        : (timeline.navigation.get(opener)?.lastActionAtMs ?? null),
    nowMs: signal.receivedAt,
    hasUnrecordedAction,
    resumedAtMs: timeline.resumedAtMs,
  });
}

function classifyPageOpenCauseForOpener(input: {
  readonly lastActionAtMs: number | null;
  readonly nowMs: number;
  readonly hasUnrecordedAction: boolean;
  readonly resumedAtMs: number | null;
}): 'action' | 'user' {
  const hasRecordedActionAfterResume =
    input.resumedAtMs !== null &&
    input.lastActionAtMs !== null &&
    input.lastActionAtMs >= input.resumedAtMs;
  const lastRecordedActionAtMs =
    input.hasUnrecordedAction && !hasRecordedActionAfterResume
      ? null
      : input.lastActionAtMs;
  return classifyPageOpenCause(lastRecordedActionAtMs, input.nowMs);
}

function applyPageClosed(
  timeline: Timeline,
  pageId: PageId,
  receivedAt: number,
): Timeline {
  const pages = closePage(timeline.pages, pageId);
  const next = {
    ...timeline,
    pages,
    pendingPausedNavigationTriggers: withoutPendingTrigger(timeline, pageId),
  };
  if (!hasOpenPages(pages)) return { ...next, hasEnded: true };
  const event: RecordingEvent = {
    kind: 'page-closed',
    offsetMs: offsetFor(timeline, receivedAt, 0),
    pageId,
  };
  return withEvents(next, [event]);
}

/**
 * Folds one browser signal into the timeline. An opened dialog and a closed
 * browser carry no event of their own; the session handles them.
 */
export function applySignal(timeline: Timeline, signal: PageSignal): Timeline {
  const known = {
    ...timeline,
    pages: registerPage(timeline.pages, signal.pageId, null),
  };
  switch (signal.kind) {
    case 'dom':
      return applyDom(known, signal);
    case 'navigation':
      return applyNavigation(known, signal);
    case 'page-opened':
      return applyPageOpened(timeline, signal);
    case 'page-closed':
      return applyPageClosed(known, signal.pageId, signal.receivedAt);
    case 'dialog-closed':
      return applyDialogAnswer(known, {
        dialog: signal,
        answer: signal,
        nowMs: signal.receivedAt,
      });
    case 'browser-closed':
    case 'dialog-opened':
      return timeline;
  }
}

/** Adds the answer the user gave to a dialog, stamped when it was given. */
export function applyDialogAnswer(
  timeline: Timeline,
  input: DialogAnswerInput,
): Timeline {
  const offsetMs = offsetFor(timeline, input.nowMs, 0);
  return withEvents(timeline, [
    dialogToEvent(input.dialog, input.answer, offsetMs),
  ]);
}
