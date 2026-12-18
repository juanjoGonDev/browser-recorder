import { classifyNavigation } from './classify-navigation.ts';
import type {
  NavigationHistory,
  NavigationInput,
  NavigationStep,
  NavigationType,
} from './classify-navigation.ts';

export interface ReplayHistoryEntry {
  readonly liveEntryId: number | null;
  readonly url: string | null;
}

/** Replay-visible history positions mapped back to stable browser entries. */
export interface ReplayHistory {
  readonly entries: readonly ReplayHistoryEntry[];
  readonly currentIndex: number;
}

export interface LiveHistoryEntry {
  readonly id: number | null;
  readonly url: string;
}

export interface ReplayTraversal {
  readonly history: ReplayHistory;
  readonly navigationType: NavigationType;
  /** Position deltas only confirm direction; IDs identify entries. */
  readonly previousLiveIndex: number | null;
  readonly liveIndex: number | null;
  readonly previousLiveEntryId: number | null;
  readonly liveEntryId: number | null;
  readonly url: string;
}

export interface ReplayHistoryStep {
  readonly step: NavigationStep;
  readonly navigationType?: NavigationType;
}

export function emptyReplayHistory(): ReplayHistory {
  return { entries: [], currentIndex: -1 };
}

function replaceCurrent(
  history: ReplayHistory,
  entry: LiveHistoryEntry,
): ReplayHistory {
  const current = history.entries[history.currentIndex];
  if (current === undefined) return history;
  const entries = history.entries.map((item, index) => {
    if (index === history.currentIndex) {
      return { liveEntryId: entry.id, url: entry.url };
    }
    return entry.id !== null && item.liveEntryId === entry.id
      ? { ...item, liveEntryId: null }
      : item;
  });
  return { ...history, entries };
}

export function initialReplayEntry(
  history: ReplayHistory,
  entry: LiveHistoryEntry,
): ReplayHistory {
  if (entry.id === null || history.entries.length > 0) return history;
  return {
    entries: [{ liveEntryId: entry.id, url: entry.url }],
    currentIndex: 0,
  };
}

export function invalidateReplayMappings(
  history: ReplayHistory,
  liveEntryIds: ReadonlySet<number>,
): ReplayHistory {
  const entries = history.entries.map((entry) =>
    entry.liveEntryId !== null && liveEntryIds.has(entry.liveEntryId)
      ? { ...entry, liveEntryId: null }
      : entry,
  );
  if (entries.every((entry, index) => entry === history.entries[index])) {
    return history;
  }
  return { ...history, entries };
}

export function replayIndexForEntryId(
  history: ReplayHistory,
  liveEntryId: number,
): number | null {
  const index = history.entries.findIndex(
    (entry) => entry.liveEntryId === liveEntryId,
  );
  return index < 0 ? null : index;
}

function appendEntry(
  history: ReplayHistory,
  entry: LiveHistoryEntry,
): ReplayHistory {
  const entries = history.entries.slice(0, history.currentIndex + 1);
  const replaced =
    entry.id === null
      ? entries
      : entries.map((item) =>
          item.liveEntryId === entry.id ? { ...item, liveEntryId: null } : item,
        );
  const next = [...replaced, { liveEntryId: entry.id, url: entry.url }];
  return { entries: next, currentIndex: next.length - 1 };
}

export interface ImplicitEntryInput {
  readonly previousLiveEntryId: number | null;
  readonly entry: LiveHistoryEntry;
  /** `replace` keeps the replay position even under a new live entry ID. */
  readonly navigationType: NavigationType;
}

/** Incorporates a live entry that caused no recorded navigation step. */
export function recordImplicitEntry(
  history: ReplayHistory,
  { previousLiveEntryId, entry, navigationType }: ImplicitEntryInput,
): ReplayHistory {
  // A reload keeps its entry, so an unread ID must not drop the known one.
  if (navigationType === 'reload') {
    return entry.id === null ? history : replaceCurrent(history, entry);
  }
  // Two unknown IDs are not the same entry: an unread push still adds one.
  const isSameEntry = entry.id !== null && entry.id === previousLiveEntryId;
  return navigationType === 'replace' || isSameEntry
    ? replaceCurrent(history, entry)
    : appendEntry(history, entry);
}

function replayIndexFor(
  history: ReplayHistory,
  liveEntryId: number,
): number | null {
  return replayIndexForEntryId(history, liveEntryId);
}

function stepsForDelta(delta: number): NavigationStep[] {
  const kind = delta < 0 ? 'go-back' : 'go-forward';
  return Array.from({ length: Math.abs(delta) }, () => ({ kind }));
}

function isBrowserTraversal(navigationType: NavigationType): boolean {
  return navigationType === 'back_forward' || navigationType === 'traverse';
}

function liveHistoryDelta({
  previousLiveIndex,
  liveIndex,
}: ReplayTraversal): number | null {
  if (previousLiveIndex === null || liveIndex === null) return null;
  return liveIndex - previousLiveIndex;
}

function destinationStep(url: string): NavigationStep[] {
  return [{ kind: 'goto', url }];
}

interface NativeTraversalInput {
  readonly history: ReplayHistory;
  readonly liveEntryId: number;
  readonly liveDelta: number;
  readonly url: string;
}

function nativeTraversalSteps({
  history,
  liveEntryId,
  liveDelta,
  url,
}: NativeTraversalInput): NavigationStep[] {
  const targetIndex = replayIndexFor(history, liveEntryId);
  if (targetIndex === null) return destinationStep(url);
  const replayDelta = targetIndex - history.currentIndex;
  if (replayDelta === 0 || Math.sign(replayDelta) !== Math.sign(liveDelta)) {
    return destinationStep(url);
  }
  return stepsForDelta(replayDelta);
}

/** Uses native traversal only when the destination entry maps unambiguously. */
export function replayTraversalSteps({
  history,
  navigationType,
  previousLiveIndex,
  liveIndex,
  previousLiveEntryId,
  liveEntryId,
  url,
}: ReplayTraversal): readonly NavigationStep[] | null {
  const traversal = {
    history,
    navigationType,
    previousLiveIndex,
    liveIndex,
    previousLiveEntryId,
    liveEntryId,
    url,
  };
  if (!isBrowserTraversal(navigationType)) return null;
  const liveDelta = liveHistoryDelta(traversal);
  if (
    previousLiveEntryId === null ||
    liveEntryId === null ||
    liveDelta === null ||
    liveDelta === 0
  ) {
    return destinationStep(url);
  }
  return nativeTraversalSteps({ history, liveEntryId, liveDelta, url });
}

export interface ReplayNavigationStepsInput {
  readonly navigation: NavigationInput;
  readonly navigationHistory: NavigationHistory;
  readonly history: ReplayHistory;
  readonly previousLiveEntryId: number | null;
  readonly liveEntryId: number | null;
  readonly hasIndependentSameUrlChange: boolean;
  readonly shouldForceGoto: boolean;
  readonly isOpeningNavigation: boolean;
}

export function replayNavigationSteps({
  navigation,
  navigationHistory,
  history,
  previousLiveEntryId,
  liveEntryId,
  hasIndependentSameUrlChange,
  shouldForceGoto,
  isOpeningNavigation,
}: ReplayNavigationStepsInput): readonly NavigationStep[] {
  if (hasIndependentSameUrlChange) return [];
  const replaySteps = replayTraversalSteps({
    history,
    navigationType: navigation.navigationType,
    previousLiveIndex: navigationHistory.previousEntryIndex,
    liveIndex: navigation.entryIndex,
    previousLiveEntryId,
    liveEntryId,
    url: navigation.url,
  });
  if (replaySteps !== null) return replaySteps;
  if (shouldForceGoto) return [{ kind: 'goto', url: navigation.url }];
  if (isOpeningNavigation) return [];
  return classifyNavigation(navigation, navigationHistory);
}

function recordGoto(
  history: ReplayHistory,
  entry: LiveHistoryEntry,
  url: string,
): ReplayHistory {
  const current = history.entries[history.currentIndex];
  return current?.url === url
    ? replaceCurrent(history, { ...entry, url })
    : appendEntry(history, { ...entry, url });
}

function recordWaitForUrl(
  history: ReplayHistory,
  entry: LiveHistoryEntry,
  navigationType: NavigationType | undefined,
): ReplayHistory {
  const currentEntryId = history.entries[history.currentIndex]?.liveEntryId;
  return navigationType === 'replace' ||
    (entry.id !== null && currentEntryId === entry.id)
    ? replaceCurrent(history, entry)
    : appendEntry(history, entry);
}

export function recordReplayStep(
  history: ReplayHistory,
  entry: LiveHistoryEntry,
  input: ReplayHistoryStep,
): ReplayHistory {
  const { step, navigationType } = input;
  switch (step.kind) {
    case 'goto':
      return recordGoto(history, entry, step.url);
    case 'wait-for-url':
      return recordWaitForUrl(history, entry, navigationType);
    case 'go-back':
      return moveIndex(history, -1);
    case 'go-forward':
      return moveIndex(history, 1);
    case 'reload':
      return replaceCurrent(history, entry);
  }
}

function moveIndex(history: ReplayHistory, delta: number): ReplayHistory {
  if (history.entries.length === 0) return history;
  const currentIndex = Math.max(
    0,
    Math.min(history.entries.length - 1, history.currentIndex + delta),
  );
  return { ...history, currentIndex };
}
