// A virtual clock in which waiting is concurrent: a timer fires when the
// clock reaches it, and the clock moves on only once everything that can run
// without time passing has run. It lets a test tell which of two things that
// wait at the same time ends first, which the sequential `virtualTime` (every
// sleep advances the clock at once) cannot.
export interface ConcurrentClock {
  readonly now: () => number;
  readonly sleep: (ms: number) => Promise<void>;
  readonly sleeps: number[];
  /** Drives the clock until `work` settles; nothing else ever moves it. */
  readonly run: <T>(work: Promise<T>) => Promise<T>;
}

interface Timer {
  readonly due: number;
  readonly resolve: () => void;
}

export function concurrentClock(): ConcurrentClock {
  let current = 0;
  const timers: Timer[] = [];
  const sleeps: number[] = [];
  const nextTimer = (): Timer => {
    timers.sort((first, second) => first.due - second.due);
    return timers.splice(0, 1)[0];
  };
  return {
    now: () => current,
    sleeps,
    sleep: (ms) =>
      new Promise((resolve) => {
        sleeps.push(ms);
        timers.push({ due: current + ms, resolve });
      }),
    async run(work) {
      const outcome = { isDone: false };
      const track = (): void => {
        outcome.isDone = true;
      };
      const isDone = (): boolean => outcome.isDone;
      work.then(track, track);
      while (!isDone()) {
        await new Promise((resolve) => setImmediate(resolve));
        if (isDone()) break;
        if (timers.length === 0)
          throw new Error('Nothing is waiting and the work has not ended');
        const next = nextTimer();
        current = Math.max(current, next.due);
        next.resolve();
      }
      return work;
    },
  };
}
