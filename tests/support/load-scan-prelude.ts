import vm from 'node:vm';

import { conditionPrelude } from '../../src/script-generation/domain/condition-prelude.ts';
import { repeatPrelude } from '../../src/script-generation/domain/repeat-prelude.ts';
import { scanPrelude } from '../../src/script-generation/domain/scan-prelude.ts';

export type Result = 'holds' | 'fails' | 'pending';

/** What a check reads from one candidate. */
export interface FakeCandidate {
  readonly count: () => Promise<number>;
  readonly getAttribute: (name: string) => Promise<string | null>;
  readonly innerText: () => Promise<string>;
  readonly isEnabled: () => Promise<boolean>;
}

export interface FakeCandidates {
  readonly count: () => Promise<number>;
  readonly nth: (index: number) => FakeCandidate;
}

export interface CandidateProbe {
  readonly date: (
    item: FakeCandidate,
    source: { kind: 'attribute'; name: string } | { kind: 'text' },
    formats: readonly string[],
  ) => Promise<unknown>;
  readonly inRange: (day: unknown, range: unknown) => Result;
  readonly state: (item: FakeCandidate, state: string) => Promise<Result>;
  readonly some: (
    locator: FakeCandidates,
    where: CandidateCheck,
    max: number,
  ) => Promise<Result>;
}

export type CandidateCheck = (
  probe: CandidateProbe,
  item: FakeCandidate,
) => Promise<Result>;

export interface FakePage {
  readonly isClosed: () => boolean;
  readonly waitForLoadState: () => Promise<void>;
}

export interface ObserveOptions {
  readonly env: Record<string, string>;
  readonly sleep: (ms: number) => Promise<void>;
  readonly skipped: Set<number>;
  readonly print: (line: string) => void;
  readonly pause: (ms: number) => void;
  readonly guard: <T>(work: Promise<T>) => Promise<T>;
  readonly rewind: (ms: number) => void;
  readonly setStep: (step: number) => void;
}

export interface PickSpec {
  readonly page: FakePage;
  readonly step: number;
  readonly windowMs: number;
  readonly maxCandidates: number;
  readonly ifNone: 'fail' | 'skip';
}

export interface Picked {
  readonly locator: FakeCandidate;
  readonly position: number;
  readonly scanned: number;
}

export interface RepeatSpec {
  readonly page: FakePage;
  readonly step: number;
  readonly body: readonly [number, number];
  readonly startMs: number;
  readonly maxIterations: number;
  readonly windowMs: number;
  readonly ifExhausted: 'fail' | 'continue';
}

export interface ScanRuntime {
  readonly createPicking: (options: ObserveOptions) => {
    pick: (
      spec: PickSpec,
      locator: FakeCandidates,
      where: CandidateCheck,
    ) => Promise<Picked | null>;
  };
  readonly createRepeating: (options: ObserveOptions) => {
    repeat: (
      spec: RepeatSpec,
      evaluate: (probe: CandidateProbe) => Promise<Result>,
      body: () => Promise<void>,
    ) => Promise<void>;
  };
  readonly notFoundError: new (message: string) => Error & {
    readonly exitCode: number;
  };
  readonly conditionError: new (message: string) => Error;
}

const DEFAULT_WAIT_MS = 10_000;

/** Evaluates the scan and repeat runtime the way a generated script carries it. */
export function loadScanPrelude(): ScanRuntime {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    'vm',
    'DEFAULT_WAIT_MS',
    `${conditionPrelude}\n${scanPrelude}\n${repeatPrelude}\nreturn { createPicking, createRepeating, notFoundError: NotFoundError, conditionError: ConditionError };`,
  ) as (vmModule: typeof vm, waitMs: number) => ScanRuntime;
  return factory(vm, DEFAULT_WAIT_MS);
}
