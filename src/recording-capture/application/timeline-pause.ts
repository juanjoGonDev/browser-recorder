import { reconcilePages } from '../domain/reconcile-pages.ts';
import type { PageStates } from '../domain/reconcile-pages.ts';
import type { PageSignal } from './ports/browser-launcher.ts';
import { applySignal, offsetFor, withEvents } from './session-timeline.ts';
import type { Timeline } from './session-timeline.ts';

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
  const catchUp = reconcilePages(pause.recordedPages, currentPages, offsetMs);
  const pendingPausedNavigationTriggers = new Set(
    [...pause.triggeredPageIds].filter(
      (pageId) =>
        !pause.navigatedPageIds.has(pageId) &&
        currentPages.get(pageId)?.isOpen !== false,
    ),
  );
  const resumed: Timeline = {
    ...timeline,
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
  return {
    ...tracked,
    pause: {
      ...pause,
      navigatedPageIds: new Set([...pause.navigatedPageIds, signal.pageId]),
    },
  };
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
