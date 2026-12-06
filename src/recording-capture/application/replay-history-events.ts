import { recordReplayStep } from '../domain/replay-history.ts';
import type { ReplayHistory } from '../domain/replay-history.ts';
import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { NavigationStep } from '../domain/classify-navigation.ts';

interface ReplayTrackedNavigation {
  readonly entryIndex: number | null;
  readonly replayHistory: ReplayHistory;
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
        current.entryIndex,
        step,
      ),
    });
  }
  return updated;
}
