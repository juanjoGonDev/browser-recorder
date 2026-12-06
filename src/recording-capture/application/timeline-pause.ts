import { reconcilePages } from '../domain/reconcile-pages.ts';
import type { PageStates } from '../domain/reconcile-pages.ts';
import {
  invalidateReplayMappings,
  replayIndexForEntryId,
} from '../domain/replay-history.ts';
import type { ReplayHistory } from '../domain/replay-history.ts';
import type { PageSignal } from './ports/browser-launcher.ts';
import { applySignal, offsetFor, withEvents } from './session-timeline.ts';
import type { Timeline } from './session-timeline.ts';
import type { PageNavigation } from './session-timeline-state.ts';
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
  const isPassive =
    signal.payload.kind === 'hover' || signal.payload.kind === 'scroll';
  return isPassive
    ? timeline
    : rememberPausedNavigationTrigger(timeline, signal.pageId);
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

function isTraversalOrReload(
  signal: Extract<PageSignal, { kind: 'navigation' }>,
): boolean {
  return (
    signal.navigationType === 'reload' ||
    signal.navigationType === 'back_forward' ||
    signal.navigationType === 'traverse'
  );
}

function allMappedEntryIds(history: ReplayHistory): number[] {
  return history.entries.flatMap((entry) =>
    entry.liveEntryId === null ? [] : [entry.liveEntryId],
  );
}

function entryIdsAfter(history: ReplayHistory, index: number): number[] {
  return history.entries
    .slice(index + 1)
    .flatMap((entry) =>
      entry.liveEntryId === null ? [] : [entry.liveEntryId],
    );
}

function forwardEntryIds(
  history: ReplayHistory,
  previousEntryId: number | null,
): number[] {
  if (previousEntryId === null) return allMappedEntryIds(history);
  const index = replayIndexForEntryId(history, previousEntryId);
  return index === null
    ? allMappedEntryIds(history)
    : entryIdsAfter(history, index);
}

function replacedSameEntry(
  signal: Extract<PageSignal, { kind: 'navigation' }>,
  previous: PageNavigation,
  entryId: number,
): Set<number> {
  return signal.url === previous.url ? new Set() : new Set([entryId]);
}

function entriesReplacedBy(
  signal: Extract<PageSignal, { kind: 'navigation' }>,
  previous: PageNavigation | undefined,
  history: ReplayHistory,
): Set<number> {
  if (isTraversalOrReload(signal)) return new Set();
  const liveEntryId = signal.entryId ?? null;
  const previousId = previous?.entryId ?? null;
  if (liveEntryId === null) return new Set(allMappedEntryIds(history));
  if (liveEntryId === previousId && previous !== undefined) {
    return replacedSameEntry(signal, previous, liveEntryId);
  }
  return new Set([...forwardEntryIds(history, previousId), liveEntryId]);
}

function changedEntriesDuringPause(
  timeline: Timeline,
  signal: Extract<PageSignal, { kind: 'navigation' }>,
  changed: ReadonlyMap<PageId, ReadonlySet<number>>,
): ReadonlyMap<PageId, ReadonlySet<number>> {
  const previous = timeline.navigation.get(signal.pageId);
  if (isTraversalOrReload(signal)) return changed;
  if (
    previous?.entryId === (signal.entryId ?? null) &&
    previous.url === signal.url
  ) {
    return changed;
  }
  const changedIds = entriesReplacedBy(
    signal,
    previous,
    previous?.replayHistory ?? { entries: [], currentIndex: -1 },
  );
  const updated = new Map(changed);
  updated.set(
    signal.pageId,
    new Set([...(updated.get(signal.pageId) ?? []), ...changedIds]),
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
    case 'dialog-closed':
      return rememberPausedNavigationTrigger(timeline, signal.pageId);
    case 'dialog-opened':
    case 'browser-closed':
      return timeline;
  }
}
