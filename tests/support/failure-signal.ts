const PENDING_AFTER_MS = 40;

export interface FailureSignal {
  readonly guard: <T>(promise: Promise<T>) => Promise<T>;
  readonly isFailed: () => boolean;
  readonly fail: (error: Error) => void;
}

/** A replay failure signal like the runtime's: guarded waits reject when it fires. */
export function failureSignal(): FailureSignal {
  let isFailed = false;
  let reject: (error: Error) => void = () => undefined;
  const signal = new Promise<never>((_resolve, rejectSignal) => {
    reject = rejectSignal;
  });
  signal.catch(() => undefined);
  return {
    guard: (promise) => Promise.race([promise, signal]),
    isFailed: () => isFailed,
    fail(error) {
      isFailed = true;
      reject(error);
    },
  };
}

/** A call that never answers: only a guard on the failure signal can end its wait. */
export const never = (): Promise<never> => new Promise<never>(() => undefined);

/** Lets a run reach the call it waits on before the failure fires. */
export const untilWaiting = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

/**
 * What a run did once the failure fired: the error it ended with, or the word
 * for a run that was still waiting (a missing guard) or ended quietly.
 */
export async function outcomeOf(run: Promise<unknown>): Promise<unknown> {
  return Promise.race([
    run.then(
      () => 'resolved',
      (error: unknown) => error,
    ),
    new Promise<string>((resolve) =>
      setTimeout(() => {
        resolve('pending');
      }, PENDING_AFTER_MS),
    ),
  ]);
}
