import type { NavigationStep, NavigationType } from './classify-navigation.ts';

/** Replay-visible history positions mapped back to browser history entries. */
export interface ReplayHistory {
  readonly liveEntryIndexes: readonly (number | null)[];
  readonly currentIndex: number;
}

export interface ReplayTraversal {
  readonly history: ReplayHistory;
  readonly navigationType: NavigationType;
  readonly previousLiveIndex: number | null;
  readonly liveIndex: number | null;
  readonly url: string;
}

export function emptyReplayHistory(): ReplayHistory {
  return { liveEntryIndexes: [], currentIndex: -1 };
}

export function initialReplayEntry(
  history: ReplayHistory,
  liveIndex: number | null,
): ReplayHistory {
  if (liveIndex === null || history.liveEntryIndexes.length > 0) return history;
  return { liveEntryIndexes: [liveIndex], currentIndex: 0 };
}

export function invalidateReplayMappings(
  history: ReplayHistory,
  liveIndexes: ReadonlySet<number>,
): ReplayHistory {
  const liveEntryIndexes = history.liveEntryIndexes.map((index) =>
    index !== null && liveIndexes.has(index) ? null : index,
  );
  if (
    liveEntryIndexes.every((index, i) => index === history.liveEntryIndexes[i])
  )
    return history;
  return { ...history, liveEntryIndexes };
}

function replayIndexFor(
  history: ReplayHistory,
  liveIndex: number,
): number | null {
  for (
    let index = history.liveEntryIndexes.length - 1;
    index >= 0;
    index -= 1
  ) {
    if (history.liveEntryIndexes[index] === liveIndex) return index;
  }
  return null;
}

function stepsForDelta(delta: number): NavigationStep[] {
  const kind = delta < 0 ? 'go-back' : 'go-forward';
  return Array.from({ length: Math.abs(delta) }, () => ({ kind }));
}

/** Uses history commands only when replay contains the live destination. */
export function replayTraversalSteps({
  history,
  navigationType,
  previousLiveIndex,
  liveIndex,
  url,
}: ReplayTraversal): readonly NavigationStep[] | null {
  if (navigationType !== 'back_forward' && navigationType !== 'traverse') {
    return null;
  }
  if (previousLiveIndex === null || liveIndex === null) return null;
  const liveDelta = liveIndex - previousLiveIndex;
  if (liveDelta === 0) return [{ kind: 'goto', url }];
  const targetIndex = replayIndexFor(history, liveIndex);
  if (targetIndex === null) return [{ kind: 'goto', url }];
  const replayDelta = targetIndex - history.currentIndex;
  if (replayDelta === 0 || Math.sign(replayDelta) !== Math.sign(liveDelta)) {
    return [{ kind: 'goto', url }];
  }
  return stepsForDelta(replayDelta);
}

function appendEntry(
  history: ReplayHistory,
  liveIndex: number | null,
): ReplayHistory {
  const entries = history.liveEntryIndexes.slice(0, history.currentIndex + 1);
  const replaced =
    liveIndex === null
      ? entries
      : entries.map((entry) => (entry === liveIndex ? null : entry));
  const liveEntryIndexes = [...replaced, liveIndex];
  return { liveEntryIndexes, currentIndex: liveEntryIndexes.length - 1 };
}

function moveIndex(history: ReplayHistory, delta: number): ReplayHistory {
  if (history.liveEntryIndexes.length === 0) return history;
  const currentIndex = Math.max(
    0,
    Math.min(history.liveEntryIndexes.length - 1, history.currentIndex + delta),
  );
  return { ...history, currentIndex };
}

export function recordReplayStep(
  history: ReplayHistory,
  liveIndex: number | null,
  step: NavigationStep,
): ReplayHistory {
  switch (step.kind) {
    case 'goto':
      return appendEntry(history, liveIndex);
    case 'wait-for-url':
      if (
        liveIndex !== null &&
        history.liveEntryIndexes[history.currentIndex] === liveIndex
      ) {
        return history;
      }
      return appendEntry(history, liveIndex);
    case 'go-back':
      return moveIndex(history, -1);
    case 'go-forward':
      return moveIndex(history, 1);
    case 'reload':
      return history;
  }
}
