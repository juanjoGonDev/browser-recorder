import {
  initialReplayEntry,
  recordImplicitEntry,
  recordReplayStep,
  replayIndexForEntryId,
} from '../domain/replay-history.ts';
import type {
  LiveHistoryEntry,
  ReplayHistory,
} from '../domain/replay-history.ts';
import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { NavigationStep } from '../domain/classify-navigation.ts';
import type { PageSignal } from './ports/browser-launcher.ts';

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

export interface ReplayHistoryAfterNavigation {
  readonly history: ReplayHistory;
  readonly previousEntryId: number | null;
  readonly wasOpenedByAction: boolean;
  readonly entry: LiveHistoryEntry;
  readonly isPaused: boolean;
  readonly hasEvents: boolean;
  readonly isOpeningUrl: boolean;
}

export function replayHistoryAfterNavigation({
  history,
  previousEntryId,
  wasOpenedByAction,
  entry,
  isPaused,
  hasEvents,
  isOpeningUrl,
}: ReplayHistoryAfterNavigation): ReplayHistory {
  if (isPaused) return history;
  if (wasOpenedByAction && isOpeningUrl) {
    return initialReplayEntry(history, entry);
  }
  if (hasEvents) return history;
  return recordImplicitEntry(history, previousEntryId, entry);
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
  if (event.kind === 'goto' || event.kind === 'wait-for-url') {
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
}: {
  readonly navigation: ReadonlyMap<PageId, T>;
  readonly events: readonly RecordingEvent[];
  readonly isPaused: boolean;
  readonly reloadedPageId?: PageId;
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
          url: 'url' in step ? step.url : (current.url ?? ''),
        },
        step,
      ),
    });
  }
  return updated;
}

type NavigationSignal = Extract<PageSignal, { kind: 'navigation' }>;

function isTraversalOrReload(signal: NavigationSignal): boolean {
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
