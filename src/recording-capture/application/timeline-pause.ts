import { reconcilePages } from '../domain/reconcile-pages.ts';
import type { PageStates } from '../domain/reconcile-pages.ts';
import { invalidateReplayMappings } from '../domain/replay-history.ts';
import type { ReplayHistory } from '../domain/replay-history.ts';
import type { PageSignal } from './ports/browser-launcher.ts';
import { applySignal, offsetFor, withEvents } from './session-timeline.ts';
import type { Timeline } from './session-timeline.ts';
import type { PageId } from '../../shared/domain/recording-event.ts';

/** The page states the timeline tracks, as they are right now. */
function pageStatesOf(timeline: Timeline): PageStates {
  return new Map(
    [...timeline.pages].map(([pageId, record]) => {
      const navigation = timeline.navigation.get(pageId);
      return [
        pageId,
        {
          url: navigation?.url ?? navigation?.openedUrl ?? null,
          isOpen: record.isOpen,
          openerPageId: record.openerPageId,
        },
      ];
    }),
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
  const changedHistory = new Map(pause.changedHistoryEntries);
  const navigation = new Map(timeline.navigation);
  for (const [pageId, entries] of changedHistory) {
    const page = navigation.get(pageId);
    if (page !== undefined) {
      navigation.set(pageId, {
        ...page,
        replayHistory: invalidateReplayMappings(page.replayHistory, entries),
      });
    }
  }
  const catchUp = reconcilePages({
    recorded: pause.recordedPages,
    current: currentPages,
    offsetMs,
    forceGotoPageIds: new Set(changedHistory.keys()),
  });
  const pendingPausedNavigationTriggers = new Set(
    [...pause.triggeredPageIds].filter(
      (pageId) =>
        !pause.navigatedPageIds.has(pageId) &&
        currentPages.get(pageId)?.isOpen !== false,
    ),
  );
  const resumed: Timeline = {
    ...timeline,
    navigation,
    t0: timeline.t0 + (nowMs - pause.pausedAtMs),
    pause: null,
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

function rememberPausedTrigger(
  timeline: Timeline,
  signal: Extract<PageSignal, { kind: 'dom' }>,
): Timeline {
  const pause = timeline.pause;
  const isPassive =
    signal.payload.kind === 'hover' || signal.payload.kind === 'scroll';
  if (pause === null || isPassive) return timeline;
  return {
    ...timeline,
    pause: {
      ...pause,
      triggeredPageIds: new Set([...pause.triggeredPageIds, signal.pageId]),
    },
  };
}

function trackPausedNavigation(
  timeline: Timeline,
  signal: Extract<PageSignal, { kind: 'navigation' }>,
): Timeline {
  const tracked = trackOnly(timeline, signal);
  const pause = tracked.pause;
  if (pause === null) return tracked;
  const changedHistoryEntries = changedEntriesDuringPause(
    timeline,
    signal,
    pause.changedHistoryEntries,
  );
  return {
    ...tracked,
    pause: {
      ...pause,
      navigatedPageIds: new Set([...pause.navigatedPageIds, signal.pageId]),
      changedHistoryEntries,
    },
  };
}

function isNewHistoryEntry(
  signal: Extract<PageSignal, { kind: 'navigation' }>,
) {
  return (
    signal.navigationType === 'navigate' ||
    signal.navigationType === 'push' ||
    signal.navigationType === 'replace' ||
    signal.navigationType === 'unknown'
  );
}

function entriesReplacedBy(
  signal: Extract<PageSignal, { kind: 'navigation' }>,
  previousIndex: number | null,
  history: ReplayHistory,
): ReadonlySet<number> {
  if (!isNewHistoryEntry(signal)) return new Set();
  const reusedIndex = signal.entryIndex ?? previousIndex;
  const replaced = history.liveEntryIndexes.filter(
    (index): index is number =>
      index !== null &&
      (signal.navigationType === 'replace'
        ? index === reusedIndex
        : previousIndex === null || index > previousIndex),
  );
  return new Set(reusedIndex === null ? replaced : [...replaced, reusedIndex]);
}

function changedEntriesDuringPause(
  timeline: Timeline,
  signal: Extract<PageSignal, { kind: 'navigation' }>,
  changed: ReadonlyMap<PageId, ReadonlySet<number>>,
): ReadonlyMap<PageId, ReadonlySet<number>> {
  if (!isNewHistoryEntry(signal)) return changed;
  const previous = timeline.navigation.get(signal.pageId);
  const priorIndexes = entriesReplacedBy(
    signal,
    previous?.entryIndex ?? null,
    previous?.replayHistory ?? { liveEntryIndexes: [], currentIndex: -1 },
  );
  const updated = new Map(changed);
  updated.set(
    signal.pageId,
    new Set([...(updated.get(signal.pageId) ?? []), ...priorIndexes]),
  );
  return updated;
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
  if (timeline.pause === null) {
    return isStaleHover(timeline, signal)
      ? timeline
      : applySignal(timeline, signal);
  }
  switch (signal.kind) {
    case 'navigation':
      return trackPausedNavigation(timeline, signal);
    case 'page-opened':
    case 'page-closed':
      return trackOnly(timeline, signal);
    case 'dom':
      return rememberPausedTrigger(timeline, signal);
    case 'dialog-opened':
    case 'dialog-closed':
    case 'browser-closed':
      return timeline;
  }
}
