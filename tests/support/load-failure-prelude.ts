import { failurePrelude } from '../../src/script-generation/domain/failure-prelude.ts';

export interface FailureSettings {
  readonly print: (line: string) => void;
  readonly describeStep: () => number | null;
  readonly elapsed: () => number;
  readonly isOver: () => boolean;
  readonly capture: () => Promise<void>;
  readonly close: () => Promise<void>;
  readonly release: () => void;
  readonly markFailed: () => void;
  readonly cancelTimers?: () => void;
}

export interface Failure {
  readonly isFailed: () => boolean;
  readonly guard: <T>(promise: Promise<T>) => Promise<T>;
  readonly fail: (error: unknown) => Promise<void>;
}

export interface FailurePreludeModule {
  readonly createFailure: (settings: FailureSettings) => Failure;
  readonly createSleeper: () => {
    readonly sleep: (ms: number) => Promise<void>;
    readonly cancelAll: () => void;
  };
}

/** Evaluates the failure runtime the way a generated script carries it. */
export function loadFailurePrelude(): FailurePreludeModule {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    `${failurePrelude}\nreturn { createFailure, createSleeper };`,
  ) as () => FailurePreludeModule;
  return factory();
}
