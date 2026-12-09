import { reconcilePages } from '../domain/reconcile-pages.ts';
import type { PageState, PageStates } from '../domain/reconcile-pages.ts';
import {
  initialReplayEntry,
  invalidateReplayMappings,
} from '../domain/replay-history.ts';
import { changedEntriesDuringPause } from './replay-history-events.ts';
import type { PageSignal } from './ports/browser-launcher.ts';
import {
  applySignal,
  isPassiveSignal,
  isUnrelatedToPausedTrigger,
  offsetFor,
  pageStatesOf,
  withEvents,
} from './session-timeline.ts';
import { wasReceivedWhilePaused } from './session-timeline-state.ts';
import type { Timeline } from './session-timeline.ts';
import type { PageNavigation, PauseState } from './session-timeline-state.ts';
import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';

function pendingTriggersAfterResume(
  pause: PauseState,
  currentPages: PageStates,
): ReadonlySet<PageId> {
  return new Set(
    [...pause.triggeredPageIds].filter(
      (pageId) =>
        !pause.navigatedPageIds.has(pageId) &&
        currentPages.get(pageId)?.isOpen !== false,
    ),
  );
}

/** Starts a pause; a second one changes nothing. */
export function pauseTimeline(timeline: Timeline, nowMs: number): Timeline {
  if (timeline.pause !== null) return timeline;
  return {
    ...timeline,
    pause: {
      pausedAtMs: nowMs,
      recordedPages: pageStatesOf(timeline),
      triggeredPageIds: new Set(timeline.pendingPausedNavigationTriggers),
      navigatedPageIds: new Set(),
      changedHistoryEntries: new Map(),
    },
  };
}

function withoutChangedMappings(
  current: ReadonlyMap<PageId, PageNavigation>,
  changedHistory: ReadonlyMap<PageId, ReadonlySet<number>>,
): Map<PageId, PageNavigation> {
  const navigation = new Map(current);
  for (const [pageId, entries] of changedHistory) {
    const page = navigation.get(pageId);
    if (page !== undefined) {
      navigation.set(pageId, {
        ...page,
        replayHistory: invalidateReplayMappings(page.replayHistory, entries),
      });
    }
  }
  return navigation;
}

/**
 * Replay opens an action popup on the entry its action produced, so a popup
 * the resume binds without a goto starts its replay history there.
 */
function seedBoundActionPopups(
  navigation: Map<PageId, PageNavigation>,
  catchUp: readonly RecordingEvent[],
): void {
  const gotoPageIds = new Set(
    catchUp.filter((event) => event.kind === 'goto').map((e) => e.pageId),
  );
  for (const event of catchUp) {
    const page = navigation.get(event.pageId);
    if (event.kind !== 'page-opened' || event.cause !== 'action') continue;
    if (gotoPageIds.has(event.pageId) || page?.url == null) continue;
    const entry = { id: page.entryId, url: page.url };
    const replayHistory = initialReplayEntry(page.replayHistory, entry);
    navigation.set(event.pageId, { ...page, replayHistory });
  }
}

/**
 * Ends a pause: the clock moves forward by the paused time so the pause
 * leaves no gap, and the pages that changed meanwhile are brought up to date
 * at the instant the pause began.
 */
export function resumeTimeline(timeline: Timeline, nowMs: number): Timeline {
  const { pause } = timeline;
  if (pause === null) return timeline;
  const offsetMs = offsetFor(timeline, pause.pausedAtMs, 0);
  const currentPages = pageStatesOf(timeline);
  const changedHistory = pause.changedHistoryEntries;
  const navigation = withoutChangedMappings(
    timeline.navigation,
    changedHistory,
  );
  const catchUp = reconcilePages({
    recorded: pause.recordedPages,
    current: currentPages,
    offsetMs,
    forceGotoPageIds: new Set(changedHistory.keys()),
  });
  seedBoundActionPopups(navigation, catchUp);
  const pendingPausedNavigationTriggers = pendingTriggersAfterResume(
    pause,
    currentPages,
  );
  const resumed: Timeline = {
    ...timeline,
    navigation,
    t0: timeline.t0 + (nowMs - pause.pausedAtMs),
    pause: null,
    completedPauses: [
      ...timeline.completedPauses,
      { pausedAtMs: pause.pausedAtMs, resumedAtMs: nowMs },
    ],
    pendingPausedNavigationTriggers,
    resumedAtMs: nowMs,
  };
  return withEvents(resumed, catchUp);
}

/** Elapsed active time; frozen at the pause start while paused. */
export function elapsedMs(timeline: Timeline, nowMs: number): number {
  const until = timeline.pause?.pausedAtMs ?? nowMs;
  return Math.round(until - timeline.t0);
}

function isStaleHover(timeline: Timeline, signal: PageSignal): boolean {
  if (signal.kind !== 'dom' || signal.payload.kind !== 'hover') return false;
  const { resumedAtMs } = timeline;
  if (resumedAtMs === null) return false;
  return signal.receivedAt - signal.payload.ageMs < resumedAtMs;
}

/** Tracks the page without recording anything: what a resume reconciles. */
function trackOnly(timeline: Timeline, signal: PageSignal): Timeline {
  const tracked = applySignal(timeline, signal);
  return {
    ...tracked,
    events: timeline.events,
    lastOffsetMs: timeline.lastOffsetMs,
  };
}

export function rememberPausedNavigationTrigger(
  timeline: Timeline,
  pageId: PageId,
): Timeline {
  const pause = timeline.pause;
  if (pause === null) return timeline;
  const navigatedPageIds = new Set(pause.navigatedPageIds);
  navigatedPageIds.delete(pageId);
  return {
    ...timeline,
    pause: {
      ...pause,
      triggeredPageIds: new Set([...pause.triggeredPageIds, pageId]),
      navigatedPageIds,
    },
  };
}

function rememberPausedTrigger(
  timeline: Timeline,
  signal: Extract<PageSignal, { kind: 'dom' }>,
): Timeline {
  return isPassiveSignal(signal)
    ? timeline
    : rememberPausedNavigationTrigger(timeline, signal.pageId);
}

function rememberDelayedPausedTrigger(
  timeline: Timeline,
  signal: PageSignal,
): Timeline {
  if (isPassiveSignal(signal)) return timeline;
  return {
    ...timeline,
    pendingPausedNavigationTriggers: new Set([
      ...timeline.pendingPausedNavigationTriggers,
      signal.pageId,
    ]),
  };
}

function trackPausedNavigation(
  timeline: Timeline,
  signal: Extract<PageSignal, { kind: 'navigation' }>,
): Timeline {
  const tracked = trackOnly(timeline, signal);
  const pause = tracked.pause;
  if (pause === null) return tracked;
  const changedHistoryEntries = changedEntriesDuringPause({
    navigation: timeline.navigation,
    signal,
    changed: pause.changedHistoryEntries,
  });
  return {
    ...tracked,
    pause: {
      ...pause,
      navigatedPageIds: isUnrelatedToPausedTrigger(
        timeline,
        signal,
        timeline.navigation.get(signal.pageId),
      )
        ? pause.navigatedPageIds
        : new Set([...pause.navigatedPageIds, signal.pageId]),
      changedHistoryEntries,
    },
  };
}

function gateReceiptPausedSignal(
  timeline: Timeline,
  signal: PageSignal,
): Timeline | null {
  const shouldRememberTrigger =
    signal.kind === 'dom' || signal.kind === 'dialog-closed';
  if (
    !shouldRememberTrigger ||
    !wasReceivedWhilePaused(timeline, signal.receivedAt)
  ) {
    return null;
  }
  if (signal.kind === 'dialog-closed') {
    return timeline.pause === null
      ? rememberDelayedPausedTrigger(timeline, signal)
      : rememberPausedNavigationTrigger(timeline, signal.pageId);
  }
  return timeline.pause === null
    ? rememberDelayedPausedTrigger(timeline, signal)
    : rememberPausedTrigger(timeline, signal);
}

function wasReceivedBeforeActivePause(
  timeline: Timeline,
  signal: PageSignal,
): boolean {
  return (
    timeline.pause !== null && signal.receivedAt < timeline.pause.pausedAtMs
  );
}

/**
 * Only a navigation records a URL; anything else keeps the recorded one, so
 * the resume still reconciles a URL that changed while paused.
 */
function withBaseline(
  signal: PageSignal,
  page: PageState,
  baseline: PageState,
): PageState {
  const url = signal.kind === 'navigation' ? page.url : baseline.url;
  return { ...page, isOpen: baseline.isOpen, url };
}

function applyPrePauseSignal(timeline: Timeline, signal: PageSignal): Timeline {
  const pause = timeline.pause;
  if (pause === null) return applySignal(timeline, signal);
  const hasPendingTrigger = timeline.pendingPausedNavigationTriggers.has(
    signal.pageId,
  );
  const recorded = applySignal({ ...timeline, pause: null }, signal);
  const navigatedPageIds = new Set(pause.navigatedPageIds);
  if (
    signal.kind === 'navigation' &&
    hasPendingTrigger &&
    !recorded.pendingPausedNavigationTriggers.has(signal.pageId)
  ) {
    navigatedPageIds.add(signal.pageId);
  }
  const recordedPages = new Map(pause.recordedPages);
  const recordedPage = pageStatesOf(recorded).get(signal.pageId);
  const baselinePage = pause.recordedPages.get(signal.pageId);
  if (recordedPage === undefined) recordedPages.delete(signal.pageId);
  else {
    const shouldKeepBaseline =
      signal.kind !== 'page-closed' && baselinePage !== undefined;
    recordedPages.set(
      signal.pageId,
      shouldKeepBaseline
        ? withBaseline(signal, recordedPage, baselinePage)
        : recordedPage,
    );
  }
  return { ...recorded, pause: { ...pause, recordedPages, navigatedPageIds } };
}

function applyPausedSignal(timeline: Timeline, signal: PageSignal): Timeline {
  switch (signal.kind) {
    case 'navigation':
      return trackPausedNavigation(timeline, signal);
    case 'page-opened':
    case 'page-closed':
      return trackOnly(timeline, signal);
    case 'dom':
      return rememberPausedTrigger(timeline, signal);
    case 'dialog-closed':
      return rememberPausedNavigationTrigger(timeline, signal.pageId);
    case 'dialog-opened':
    case 'browser-closed':
      return timeline;
  }
}

/**
 * Folds one signal into the timeline unless a pause or a stale hover gates it.
 * While paused only the page structure is followed, so the resume can tell
 * what changed; a closed last page still ends the run.
 */
export function applyGatedSignal(
  timeline: Timeline,
  signal: PageSignal,
): Timeline {
  const gatedSignal = gateReceiptPausedSignal(timeline, signal);
  if (gatedSignal !== null) return gatedSignal;
  if (
    timeline.pause !== null &&
    !wasReceivedBeforeActivePause(timeline, signal)
  ) {
    return applyPausedSignal(timeline, signal);
  }
  // A late delivery after the next pause began is still a stale hover.
  return isStaleHover(timeline, signal)
    ? timeline
    : applyPrePauseSignal(timeline, signal);
}
