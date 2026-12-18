import { replayIndexForEntryId } from '../domain/replay-history.ts';
import type { ReplayHistory } from '../domain/replay-history.ts';
import type { PageId } from '../../shared/domain/recording-event.ts';
import type { PageSignal } from './ports/browser-launcher.ts';

interface PauseNavigationEntry {
  readonly entryId: number | null;
  readonly entryIndex: number | null;
  readonly url: string | null;
  readonly replayHistory: ReplayHistory;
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

/**
 * Chromium keeps at most this many history entries; a push at the cap drops
 * the oldest one and commits at the same last index.
 */
const MAX_HISTORY_ENTRIES = 50;

/**
 * Chromium's location.replace commits a new entry ID at the same index, so
 * only the unchanged index tells it apart from a push, below the cap.
 */
export function isReplacementEntry(
  signal: NavigationSignal,
  previous: { readonly entryIndex: number | null },
): boolean {
  return (
    !isTraversalOrReload(signal) &&
    signal.entryIndex !== null &&
    signal.entryIndex < MAX_HISTORY_ENTRIES - 1 &&
    signal.entryIndex === previous.entryIndex
  );
}

function replacedSameEntry(
  signal: NavigationSignal,
  previous: PauseNavigationEntry,
  entryId: number,
): Set<number> {
  return signal.url === previous.url ? new Set() : new Set([entryId]);
}

interface EntryCommit {
  readonly signal: NavigationSignal;
  readonly previous: PauseNavigationEntry;
  readonly history: ReplayHistory;
  readonly liveEntryId: number;
}

function replacedWithEntry(commit: EntryCommit): Set<number> {
  const { signal, previous, history, liveEntryId } = commit;
  const previousId = previous.entryId;
  if (liveEntryId === previousId) {
    return replacedSameEntry(signal, previous, liveEntryId);
  }
  if (isReplacementEntry(signal, previous)) {
    return new Set(
      previousId === null ? [liveEntryId] : [previousId, liveEntryId],
    );
  }
  return new Set([...forwardEntryIds(history, previousId), liveEntryId]);
}

function entriesReplacedBy(
  signal: NavigationSignal,
  previous: PauseNavigationEntry | undefined,
  history: ReplayHistory,
): Set<number> {
  if (isTraversalOrReload(signal)) return new Set();
  const liveEntryId = signal.entryId ?? null;
  if (liveEntryId === null) return new Set(allMappedEntryIds(history));
  if (previous === undefined) {
    return new Set([...forwardEntryIds(history, null), liveEntryId]);
  }
  return replacedWithEntry({ signal, previous, history, liveEntryId });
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
