import type { Recording } from '../../shared/domain/recording.ts';
import type { RecordingSink } from './ports/recording-sink.ts';

/** Debounced, one-at-a-time saves of the latest recording snapshot. */
export interface SaveQueue {
  /** Saves `take()` once the window closes; a later call replaces the earlier. */
  schedule(take: () => Recording): void;
  cancel(): void;
  /** Resolves when no save is running; failed saves are not reported here. */
  idle(): Promise<void>;
  /** Cancels the pending save and writes this one now; failures reach the caller. */
  saveNow(recording: Recording): Promise<void>;
}

export function createSaveQueue(
  sink: RecordingSink,
  debounceMs: number,
): SaveQueue {
  let tail: Promise<void> = Promise.resolve();
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cancel = (): void => {
    if (timer === null) return;
    clearTimeout(timer);
    timer = null;
  };

  /** A failed save leaves the previous file intact and never blocks the next. */
  const enqueue = (recording: Recording): void => {
    tail = tail.then(() => sink.save(recording)).catch(() => undefined);
  };

  return {
    schedule: (take) => {
      cancel();
      timer = setTimeout(() => {
        timer = null;
        enqueue(take());
      }, debounceMs);
    },
    cancel,
    idle: () => tail,
    saveNow: (recording) => {
      cancel();
      const write = tail.then(() => sink.save(recording));
      tail = write.catch(() => undefined);
      return write;
    },
  };
}
