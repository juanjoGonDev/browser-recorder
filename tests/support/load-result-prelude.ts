import vm from 'node:vm';

import { conditionPrelude } from '../../src/script-generation/domain/condition-prelude.ts';
import { resultPrelude } from '../../src/script-generation/domain/result-prelude.ts';

export interface FakeLocator {
  readonly count: () => Promise<number>;
  readonly innerText: () => Promise<string>;
  readonly inputValue: () => Promise<string>;
  readonly getAttribute: (name: string) => Promise<string | null>;
  readonly evaluate: (script: unknown) => Promise<boolean>;
  readonly nth: (index: number) => FakeLocator;
}

export interface FakeProbe {
  readonly count: (locator: FakeLocator) => Promise<number>;
  readonly compare: (actual: unknown, comparison: string, n: number) => string;
}

export interface DeclaredResult {
  readonly name: string;
  readonly kind: 'assert' | 'extract';
  readonly step: number;
  readonly type: string;
}

export interface ExtractSpec {
  readonly name: string;
  readonly page: unknown;
  readonly windowMs: number;
  readonly source: { readonly kind: string; readonly name?: string };
  readonly multiple: { readonly maxItems: number } | null;
  readonly transforms: readonly unknown[];
  readonly isRequired: boolean;
  readonly isSensitiveField: boolean;
}

export interface ResultRuntime {
  readonly extract: (spec: ExtractSpec, locator: FakeLocator) => Promise<void>;
  readonly assert: (
    spec: {
      readonly name: string;
      readonly page: unknown;
      readonly windowMs: number;
      readonly onFalse: string;
    },
    evaluate: (probe: FakeProbe) => Promise<string>,
  ) => Promise<void>;
  readonly resultNumber: (name: string) => number;
  readonly finishResults: (isComplete: boolean) => void;
  readonly finish: (error: unknown) => Promise<void>;
}

interface Rig {
  readonly withResults: (
    rt: Record<string, unknown>,
    declared: readonly DeclaredResult[],
  ) => ResultRuntime;
  readonly applyTransforms: (text: string, transforms: unknown) => unknown;
  readonly createConditions: (options: unknown) => {
    decide: (spec: unknown, evaluate: unknown) => Promise<boolean>;
  };
}

const DEFAULT_WAIT_MS = 10_000;

export function loadResultRig(): Rig {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    'vm',
    'DEFAULT_WAIT_MS',
    `${conditionPrelude}\n${resultPrelude}\nreturn { withResults, applyTransforms, createConditions };`,
  ) as (vmModule: typeof vm, waitMs: number) => Rig;
  return factory(vm, DEFAULT_WAIT_MS);
}
