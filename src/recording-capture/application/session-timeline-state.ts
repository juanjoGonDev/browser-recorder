import { appendEvent } from '../domain/coalesce-events.ts';
import type {
  NavigationStep,
  NavigationType,
} from '../domain/classify-navigation.ts';
import { createPageRegistry } from '../domain/page-registry.ts';
import type { PageRegistry } from '../domain/page-registry.ts';
import { isBlank } from '../domain/reconcile-pages.ts';
import type { PageStates } from '../domain/reconcile-pages.ts';
import { emptyReplayHistory } from '../domain/replay-history.ts';
import type {
  LiveHistoryEntry,
  ReplayHistory,
} from '../domain/replay-history.ts';
import { stampOffset } from '../domain/stamp-offset.ts';
import type {
  DialogAnswer,
  DialogInput,
} from '../domain/to-recording-event.ts';
import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { PageSignal } from './ports/browser-launcher.ts';
import {
  navigationStepsFor,
  replayHistoryAfterNavigation,
  withReplayHistory,
} from './replay-history-events.ts';

type PageRecord =
  PageRegistry extends ReadonlyMap<PageId, infer Record> ? Record : never;
type NavigationSignal = Extract<PageSignal, { kind: 'navigation' }>;

export const NO_NAVIGATION: PageNavigation = {
  url: null,
  entryIndex: null,
  entryId: null,
  lastNavigationAtMs: null,
  lastActionAtMs: null,
  openedUrl: null,
  wasOpenedByAction: false,
  openingCause: 'user',
  openingUrl: null,
  actionOpenedEntry: null,
  replayHistory: emptyReplayHistory(),
};

export interface PageNavigation {
  readonly url: string | null;
  readonly entryIndex: number | null;
  readonly entryId: number | null;
  readonly lastNavigationAtMs: number | null;
  /** Receipt time of the last action performed on this page itself. */
  readonly lastActionAtMs: number | null;
  /** URL the tab was opened with; its first navigation to it is not news. */
  readonly openedUrl: string | null;
  /** Replay obtains this page from the action that opened it. */
  readonly wasOpenedByAction: boolean;
  /** Opening cause persists after the popup's first navigation. */
  readonly openingCause: 'action' | 'user';
  /** URL reported when the browser first opened the page. */
  readonly openingUrl: string | null;
  /** First entry an action-opened popup produced; resume seeds it for back. */
  readonly actionOpenedEntry: LiveHistoryEntry | null;
  readonly replayHistory: ReplayHistory;
}

/** A pause in progress: when it began and what the timeline recorded then. */
export interface PauseState {
  readonly pausedAtMs: number;
  readonly recordedPages: PageStates;
  readonly triggeredPageIds: ReadonlySet<PageId>;
  readonly navigatedPageIds: ReadonlySet<PageId>;
  /** Live entries replaced or discarded while capture was paused. */
  readonly changedHistoryEntries: ReadonlyMap<PageId, ReadonlySet<number>>;
}

export interface CompletedPauseInterval {
  readonly pausedAtMs: number;
  readonly resumedAtMs: number;
}

/** Everything the session derives from the signals received so far. */
export interface Timeline {
  readonly t0: number;
  readonly events: readonly RecordingEvent[];
  readonly lastOffsetMs: number;
  /** Receipt time of the last click, key or other page-changing action. */
  readonly lastActionAtMs: number | null;
  readonly pages: PageRegistry;
  readonly navigation: ReadonlyMap<PageId, PageNavigation>;
  /** The last page closed: nothing more can be recorded. */
  readonly hasEnded: boolean;
  /** Set while paused; signals are gated until the resume. */
  readonly pause: PauseState | null;
  /** Receipt-time intervals retained for signals delayed behind async work. */
  readonly completedPauses: readonly CompletedPauseInterval[];
  /** Paused actions whose later navigation still needs a recorded trigger. */
  readonly pendingPausedNavigationTriggers: ReadonlySet<PageId>;
  /** When the last pause ended; hovers traced before it are stale. */
  readonly resumedAtMs: number | null;
}

export interface DialogAnswerInput {
  readonly dialog: DialogInput;
  readonly answer: DialogAnswer;
  readonly nowMs: number;
}

export interface ReplayEventContext {
  readonly reloadedPageId?: PageId;
  readonly navigationType?: NavigationType;
}

function stepToEvent(
  step: NavigationStep,
  base: { readonly offsetMs: number; readonly pageId: PageId },
): RecordingEvent {
  return 'url' in step ? { ...base, ...step } : { ...base, kind: step.kind };
}

export function navigationEvents(
  timeline: Timeline,
  signal: NavigationSignal,
  previous: PageNavigation,
): RecordingEvent[] {
  const base = {
    offsetMs: offsetFor(timeline, signal.receivedAt, 0),
    pageId: signal.pageId,
  };
  const steps = navigationStepsFor({
    navigation: {
      navigationType: signal.navigationType,
      url: signal.url,
      entryIndex: signal.entryIndex,
      nowMs: signal.receivedAt,
      isPageInitiated: signal.isPageInitiated,
    },
    history: {
      lastActionAtMs: timeline.lastActionAtMs,
      lastPageActionAtMs: previous.lastActionAtMs,
      lastNavigationAtMs: previous.lastNavigationAtMs,
      currentUrl: previous.url,
      previousEntryIndex: previous.entryIndex,
    },
    isPaused: timeline.pause !== null,
    resumedAtMs: timeline.resumedAtMs,
    replayHistory: previous.replayHistory,
    previousLiveEntryId: previous.entryId,
    liveEntryId: signal.entryId ?? null,
    hasPendingTrigger:
      timeline.pause === null &&
      timeline.pendingPausedNavigationTriggers.has(signal.pageId),
    openedUrl: previous.openedUrl,
  });
  return steps.map((step) => stepToEvent(step, base));
}

function pageOpeningDetails(navigation: PageNavigation | undefined) {
  return {
    ...(navigation?.openingCause === 'action'
      ? { cause: 'action' as const }
      : {}),
    ...(navigation?.openingUrl == null
      ? {}
      : { openingUrl: navigation.openingUrl }),
    ...(navigation?.actionOpenedEntry == null
      ? {}
      : { actionOpenedUrl: navigation.actionOpenedEntry.url }),
  };
}

function pageStateOf(timeline: Timeline, pageId: PageId, record: PageRecord) {
  const navigation = timeline.navigation.get(pageId);
  return {
    url: navigation?.url ?? navigation?.openedUrl ?? null,
    isOpen: record.isOpen,
    openerPageId: record.openerPageId,
    ...pageOpeningDetails(navigation),
  };
}

export function pageStatesOf(timeline: Timeline): PageStates {
  return new Map(
    [...timeline.pages].map(([pageId, record]) => [
      pageId,
      pageStateOf(timeline, pageId, record),
    ]),
  );
}

export interface PageNavigationAfterSignalInput {
  readonly previous: PageNavigation;
  readonly signal: NavigationSignal;
  readonly events: readonly RecordingEvent[];
  readonly isPaused: boolean;
  readonly isOpeningUrl: boolean;
  readonly isUnexplainedSameUrlChange: boolean;
  readonly replayNavigationType: NavigationType;
}

/**
 * A popup's first seen navigation is its opening entry, unless page-opened
 * already reported another URL: wiring then missed the opening commit.
 */
function actionOpenedEntryAfter(
  previous: PageNavigation,
  signal: NavigationSignal,
): LiveHistoryEntry | null {
  if (previous.actionOpenedEntry !== null) return previous.actionOpenedEntry;
  if (!previous.wasOpenedByAction || signal.navigationType !== 'navigate') {
    return null;
  }
  const isOpeningSeen =
    isBlank(previous.openingUrl) || previous.openingUrl === signal.url;
  return isOpeningSeen ? { id: signal.entryId ?? null, url: signal.url } : null;
}

export function pageNavigationAfterSignal({
  previous,
  signal,
  events,
  isPaused,
  isOpeningUrl,
  isUnexplainedSameUrlChange,
  replayNavigationType,
}: PageNavigationAfterSignalInput): PageNavigation {
  return {
    url: signal.url,
    entryIndex: signal.entryIndex,
    entryId: signal.entryId ?? null,
    lastNavigationAtMs: signal.receivedAt,
    lastActionAtMs: previous.lastActionAtMs,
    openedUrl: null,
    wasOpenedByAction: false,
    openingCause: previous.openingCause,
    openingUrl: previous.openingUrl,
    actionOpenedEntry: actionOpenedEntryAfter(previous, signal),
    replayHistory: replayHistoryAfterNavigation({
      history: previous.replayHistory,
      previousLiveEntryId: previous.entryId,
      wasOpenedByAction: previous.wasOpenedByAction,
      entry: { id: signal.entryId ?? null, url: signal.url },
      navigationType: replayNavigationType,
      isPaused,
      hasEvents: events.length > 0,
      isOpeningUrl,
      isUnexplainedSameUrlChange,
    }),
  };
}

/** Paused triggers a resume keeps: no navigation fulfilled them yet. */
export function pendingTriggersAfterResume(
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

export function createTimeline(t0: number): Timeline {
  return {
    t0,
    events: [],
    lastOffsetMs: 0,
    lastActionAtMs: null,
    pages: createPageRegistry(),
    navigation: new Map(),
    hasEnded: false,
    pause: null,
    completedPauses: [],
    pendingPausedNavigationTriggers: new Set(),
    resumedAtMs: null,
  };
}

/** Whether receipt time falls inside an active or completed pause interval. */
export function wasReceivedWhilePaused(
  timeline: Timeline,
  receivedAt: number,
): boolean {
  if (timeline.pause !== null && receivedAt >= timeline.pause.pausedAtMs) {
    return true;
  }
  return timeline.completedPauses.some(
    ({ pausedAtMs, resumedAtMs }) =>
      receivedAt >= pausedAtMs && receivedAt < resumedAtMs,
  );
}

/** The clock origin when the event happened: later pauses had not moved it. */
function originAt(timeline: Timeline, happenedAt: number): number {
  const completedPauseMs = timeline.completedPauses
    .filter(({ pausedAtMs }) => pausedAtMs >= happenedAt)
    .reduce(
      (total, { pausedAtMs, resumedAtMs }) => total + resumedAtMs - pausedAtMs,
      0,
    );
  return timeline.t0 - completedPauseMs;
}

export function offsetFor(
  timeline: Timeline,
  receivedAt: number,
  ageMs: number,
): number {
  return stampOffset({
    receivedAt,
    t0: originAt(timeline, receivedAt - ageMs),
    ageMs,
    previousOffsetMs: timeline.lastOffsetMs,
  });
}

export function withEvents(
  timeline: Timeline,
  events: readonly RecordingEvent[],
  replayContext: ReplayEventContext = {},
): Timeline {
  const appended = events.reduce(appendEvent, timeline.events);
  const lastOffsetMs = events.reduce(
    (latest, event) => Math.max(latest, event.offsetMs),
    timeline.lastOffsetMs,
  );
  return {
    ...timeline,
    navigation: withReplayHistory({
      navigation: timeline.navigation,
      events,
      isPaused: timeline.pause !== null,
      ...replayContext,
    }),
    events: appended,
    lastOffsetMs,
  };
}
