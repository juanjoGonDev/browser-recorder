import {
  initialReplayEntry,
  recordImplicitEntry,
  recordReplayStep,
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
