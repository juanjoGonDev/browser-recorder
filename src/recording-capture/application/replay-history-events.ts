import { isActionRecent } from '../domain/classify-navigation.ts';
import type {
  NavigationHistory,
  NavigationInput,
  NavigationStep,
  NavigationType,
} from '../domain/classify-navigation.ts';
import {
  initialReplayEntry,
  recordImplicitEntry,
  recordReplayStep,
  replayIndexForEntryId,
  replayNavigationSteps,
} from '../domain/replay-history.ts';
import type {
  ImplicitEntryInput,
  ReplayHistory,
} from '../domain/replay-history.ts';
import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { PageSignal } from './ports/browser-launcher.ts';

export interface PendingNavigationContext {
  readonly navigation: NavigationInput;
  readonly history: NavigationHistory;
  readonly isPaused: boolean;
  readonly resumedAtMs: number | null;
}

export interface NavigationStepsInput extends PendingNavigationContext {
  readonly replayHistory: ReplayHistory;
  readonly previousLiveEntryId: number | null;
  readonly liveEntryId: number | null;
  readonly hasPendingTrigger: boolean;
  readonly openedUrl: string | null;
}

function hasRecordedActionAfterResume(
  input: PendingNavigationContext,
): boolean {
  const { history, navigation, isPaused, resumedAtMs } = input;
  const actionAtMs = history.lastPageActionAtMs;
  if (
    isPaused ||
    actionAtMs === null ||
    resumedAtMs === null ||
    actionAtMs < resumedAtMs
  ) {
    return false;
  }
  return (
    navigation.isPageInitiated || isActionRecent(actionAtMs, navigation.nowMs)
  );
}

function isSameUrlHistoryChange(input: PendingNavigationContext): boolean {
  const { navigation, history } = input;
  const isHistoryChange =
    navigation.navigationType === 'push' ||
    navigation.navigationType === 'replace';
  return isHistoryChange && navigation.url === history.currentUrl;
}

function isUnrelatedTraversal(input: PendingNavigationContext): boolean {
  const { navigation } = input;
  const isNativeTraversal =
    navigation.navigationType === 'back_forward' ||
    navigation.navigationType === 'traverse';
  return isNativeTraversal && !navigation.isPageInitiated;
}

function isBrowserStartedReload(input: PendingNavigationContext): boolean {
  const { navigation } = input;
  return navigation.navigationType === 'reload' && !navigation.isPageInitiated;
}

export function preservesPendingNavigationTrigger(
  input: PendingNavigationContext,
): boolean {
  return (
    isUnrelatedTraversal(input) ||
    isBrowserStartedReload(input) ||
    (isSameUrlHistoryChange(input) && !hasRecordedActionAfterResume(input))
  );
}

/** Only a navigation to the URL the tab opened with repeats `page-opened`. */
export function isOpeningNavigation(input: {
  readonly navigationType: NavigationInput['navigationType'];
  readonly url: string;
  readonly openedUrl: string | null;
}): boolean {
  return input.navigationType === 'navigate' && input.openedUrl === input.url;
}

export interface PendingTriggerContext extends PendingNavigationContext {
  readonly hasPendingTrigger: boolean;
}

/** A same-URL history change that no recorded action explains. */
export function isUnexplainedSameUrlChange(
  input: PendingTriggerContext,
): boolean {
  return (
    input.hasPendingTrigger &&
    isSameUrlHistoryChange(input) &&
    !hasRecordedActionAfterResume(input)
  );
}

export function navigationStepsFor(
  input: NavigationStepsInput,
): readonly NavigationStep[] {
  const hasRecordedAction = hasRecordedActionAfterResume(input);
  const hasIndependentSameUrlChange = isUnexplainedSameUrlChange(input);
  const shouldForceGoto =
    input.hasPendingTrigger &&
    !hasRecordedAction &&
    !preservesPendingNavigationTrigger(input);
  return replayNavigationSteps({
    navigation: input.navigation,
    navigationHistory: input.history,
    history: input.replayHistory,
    previousLiveEntryId: input.previousLiveEntryId,
    liveEntryId: input.liveEntryId,
    hasIndependentSameUrlChange,
    shouldForceGoto,
    isOpeningNavigation: isOpeningNavigation({
      navigationType: input.navigation.navigationType,
      url: input.navigation.url,
      openedUrl: input.openedUrl,
    }),
  });
}

interface PauseNavigationEntry {
  readonly entryId: number | null;
  readonly url: string | null;
  readonly replayHistory: ReplayHistory;
}

interface ReplayTrackedNavigation {
  readonly entryId: number | null;
  readonly url: string | null;
  readonly replayHistory: ReplayHistory;
}

export interface ReplayHistoryAfterNavigation extends ImplicitEntryInput {
  readonly history: ReplayHistory;
  readonly wasOpenedByAction: boolean;
  readonly isPaused: boolean;
  readonly hasEvents: boolean;
  readonly isOpeningUrl: boolean;
  /** Replay skips the unrecorded paused action, so it never makes this entry. */
  readonly isUnexplainedSameUrlChange: boolean;
}

export function replayHistoryAfterNavigation(
  input: ReplayHistoryAfterNavigation,
): ReplayHistory {
  const { history, entry, isPaused, hasEvents } = input;
  if (isPaused || input.isUnexplainedSameUrlChange) return history;
  if (input.wasOpenedByAction && input.isOpeningUrl) {
    return initialReplayEntry(history, entry);
  }
  if (hasEvents) return history;
  return recordImplicitEntry(history, input);
}

type ReplayCommandKind = 'reload' | 'go-back' | 'go-forward';
const REPLAY_COMMAND_KINDS: ReadonlySet<RecordingEvent['kind']> = new Set([
  'reload',
  'go-back',
  'go-forward',
]);

function isReplayCommand(
  kind: RecordingEvent['kind'],
): kind is ReplayCommandKind {
  return REPLAY_COMMAND_KINDS.has(kind);
}

function replayStepOf(
  event: RecordingEvent,
  reloadedPageId: PageId | undefined,
): NavigationStep | null {
  if (event.kind === 'wait-for-url' && event.pageId === reloadedPageId) {
    return { kind: 'reload' };
  }
  // A recorded navigation always has its URL; only an edited one is a template.
  const isNavigation = event.kind === 'goto' || event.kind === 'wait-for-url';
  if (isNavigation && typeof event.url === 'string') {
    return { kind: event.kind, url: event.url };
  }
  if (isReplayCommand(event.kind)) return { kind: event.kind };
  return null;
}

export function withReplayHistory<T extends ReplayTrackedNavigation>({
  navigation,
  events,
  isPaused,
  reloadedPageId,
  navigationType,
}: {
  readonly navigation: ReadonlyMap<PageId, T>;
  readonly events: readonly RecordingEvent[];
  readonly isPaused: boolean;
  readonly reloadedPageId?: PageId;
  readonly navigationType?: NavigationType;
}): ReadonlyMap<PageId, T> {
  if (isPaused) return navigation;
  const updated = new Map(navigation);
  for (const event of events) {
    const step = replayStepOf(event, reloadedPageId);
    const current = updated.get(event.pageId);
    if (step === null || current === undefined) continue;
    updated.set(event.pageId, {
      ...current,
      replayHistory: recordReplayStep(
        current.replayHistory,
        {
          id: current.entryId,
          url: current.url ?? ('url' in step ? step.url : ''),
        },
        {
          step,
          ...(navigationType === undefined ? {} : { navigationType }),
        },
      ),
    });
  }
  return updated;
}

type NavigationSignal = Extract<PageSignal, { kind: 'navigation' }>;

export function isTraversalOrReload(signal: NavigationSignal): boolean {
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
  signal: NavigationSignal,
  previous: PauseNavigationEntry,
  entryId: number,
): Set<number> {
  return signal.url === previous.url ? new Set() : new Set([entryId]);
}

function entriesReplacedBy(
  signal: NavigationSignal,
  previous: PauseNavigationEntry | undefined,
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

export function changedEntriesDuringPause({
  navigation,
  signal,
  changed,
}: {
  readonly navigation: ReadonlyMap<PageId, PauseNavigationEntry>;
  readonly signal: NavigationSignal;
  readonly changed: ReadonlyMap<PageId, ReadonlySet<number>>;
}): ReadonlyMap<PageId, ReadonlySet<number>> {
  const previous = navigation.get(signal.pageId);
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
