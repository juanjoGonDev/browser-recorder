import {
  classifyNavigation,
  classifyPageOpenCause,
} from '../domain/classify-navigation.ts';
import type { NavigationStep } from '../domain/classify-navigation.ts';
import {
  closePage,
  hasOpenPages,
  registerPage,
} from '../domain/page-registry.ts';
import {
  emptyReplayHistory,
  replayTraversalSteps,
} from '../domain/replay-history.ts';
import {
  dialogToEvent,
  domSignalToEvent,
} from '../domain/to-recording-event.ts';
import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { PageSignal } from './ports/browser-launcher.ts';
import type {
  DialogAnswerInput,
  PageNavigation,
  Timeline,
} from './session-timeline-state.ts';
import { offsetFor, withEvents } from './session-timeline-state.ts';
export type { DialogAnswerInput, Timeline } from './session-timeline-state.ts';
export {
  createTimeline,
  offsetFor,
  withEvents,
} from './session-timeline-state.ts';

type DomSignal = Extract<PageSignal, { kind: 'dom' }>;
type NavigationSignal = Extract<PageSignal, { kind: 'navigation' }>;
type PageOpenedSignal = Extract<PageSignal, { kind: 'page-opened' }>;

/** Pointer travel and scrolling never cause a navigation by themselves. */
const PASSIVE_KINDS: ReadonlySet<string> = new Set(['hover', 'scroll']);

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

const NO_NAVIGATION: PageNavigation = {
  url: null,
  entryIndex: null,
  lastNavigationAtMs: null,
  lastActionAtMs: null,
  openedUrl: null,
  replayHistory: emptyReplayHistory(),
};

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
  const isAction = !PASSIVE_KINDS.has(signal.payload.kind);
  const lastActionAtMs = isAction ? signal.receivedAt : timeline.lastActionAtMs;
  const next = {
    ...timeline,
    lastActionAtMs,
    pendingPausedNavigationTriggers: isAction
      ? withoutPendingTrigger(timeline, signal.pageId)
      : timeline.pendingPausedNavigationTriggers,
    navigation: isAction
      ? withPageAction(timeline, signal)
      : timeline.navigation,
  };
  return event === null ? next : withEvents(next, [event]);
}

function stepToEvent(
  step: NavigationStep,
  base: { readonly offsetMs: number; readonly pageId: PageId },
): RecordingEvent {
  return 'url' in step ? { ...base, ...step } : { ...base, kind: step.kind };
}

function navigationSteps(
  timeline: Timeline,
  signal: NavigationSignal,
  previous: PageNavigation,
): readonly NavigationStep[] {
  const hasPausedTrigger =
    timeline.pause === null &&
    timeline.pendingPausedNavigationTriggers.has(signal.pageId);
  if (hasPausedTrigger) return [{ kind: 'goto', url: signal.url }];
  const replaySteps = replayTraversalSteps({
    history: previous.replayHistory,
    navigationType: signal.navigationType,
    previousLiveIndex: previous.entryIndex,
    liveIndex: signal.entryIndex,
    url: signal.url,
  });
  if (replaySteps !== null) return replaySteps;
  const isOpeningUrl =
    previous.openedUrl === signal.url && signal.navigationType === 'navigate';
  if (isOpeningUrl) return [];
  return classifyNavigation(
    {
      navigationType: signal.navigationType,
      url: signal.url,
      entryIndex: signal.entryIndex,
      nowMs: signal.receivedAt,
      isPageInitiated: signal.isPageInitiated,
    },
    {
      lastActionAtMs: timeline.lastActionAtMs,
      lastPageActionAtMs: previous.lastActionAtMs,
      lastNavigationAtMs: previous.lastNavigationAtMs,
      currentUrl: previous.url,
      previousEntryIndex: previous.entryIndex,
    },
  );
}

function applyNavigation(
  timeline: Timeline,
  signal: NavigationSignal,
): Timeline {
  const previous = timeline.navigation.get(signal.pageId) ?? NO_NAVIGATION;
  const base = {
    offsetMs: offsetFor(timeline, signal.receivedAt, 0),
    pageId: signal.pageId,
  };
  const events = navigationSteps(timeline, signal, previous).map((step) =>
    stepToEvent(step, base),
  );
  const current: PageNavigation = {
    url: signal.url,
    entryIndex: signal.entryIndex,
    lastNavigationAtMs: signal.receivedAt,
    lastActionAtMs: previous.lastActionAtMs,
    openedUrl: null,
    replayHistory: previous.replayHistory,
  };
  const navigation = new Map(timeline.navigation).set(signal.pageId, current);
  const next = {
    ...timeline,
    navigation,
    pendingPausedNavigationTriggers: withoutPendingTrigger(
      timeline,
      signal.pageId,
    ),
  };
  const isWaitedReload =
    signal.navigationType === 'reload' &&
    events.some((event) => event.kind === 'wait-for-url');
  return withEvents(next, events, isWaitedReload ? signal.pageId : undefined);
}

function applyPageOpened(
  timeline: Timeline,
  signal: PageOpenedSignal,
): Timeline {
  const event: RecordingEvent = {
    kind: 'page-opened',
    offsetMs: offsetFor(timeline, signal.receivedAt, 0),
    pageId: signal.pageId,
    openerPageId: signal.openerPageId,
    cause: classifyPageOpenCause(timeline.lastActionAtMs, signal.receivedAt),
    url: signal.url,
  };
  const opened: PageNavigation = { ...NO_NAVIGATION, openedUrl: signal.url };
  const navigation = new Map(timeline.navigation).set(signal.pageId, opened);
  const pages = registerPage(
    timeline.pages,
    signal.pageId,
    signal.openerPageId,
  );
  return withEvents({ ...timeline, pages, navigation }, [event]);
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
