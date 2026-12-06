import { appendEvent } from '../domain/coalesce-events.ts';
import { createPageRegistry } from '../domain/page-registry.ts';
import type { PageRegistry } from '../domain/page-registry.ts';
import type { PageStates } from '../domain/reconcile-pages.ts';
import type { ReplayHistory } from '../domain/replay-history.ts';
import { stampOffset } from '../domain/stamp-offset.ts';
import type {
  DialogAnswer,
  DialogInput,
} from '../domain/to-recording-event.ts';
import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { withReplayHistory } from './replay-history-events.ts';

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

export function offsetFor(
  timeline: Timeline,
  receivedAt: number,
  ageMs: number,
): number {
  return stampOffset({
    receivedAt,
    t0: timeline.t0,
    ageMs,
    previousOffsetMs: timeline.lastOffsetMs,
  });
}

export function withEvents(
  timeline: Timeline,
  events: readonly RecordingEvent[],
  reloadedPageId?: PageId,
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
      ...(reloadedPageId === undefined ? {} : { reloadedPageId }),
    }),
    events: appended,
    lastOffsetMs,
  };
}
