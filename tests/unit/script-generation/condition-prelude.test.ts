import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

import { conditionPrelude } from '../../../src/script-generation/domain/condition-prelude.ts';

interface TextMatch {
  readonly operator: 'contains' | 'equals' | 'matches';
  readonly text: string;
  readonly isCaseSensitive: boolean;
}

interface ConditionRuntime {
  readonly conditionError: new (message: string) => Error;
  readonly patternTimeoutMs: number;
  readonly matchesText: (actual: string | null, match: TextMatch) => boolean;
}

const DEFAULT_WAIT_MS = 10_000;
// Well above the bound, far below a pattern that runs without end.
const SLOW_RUNNER_MS = 2000;

/** Evaluates the condition runtime the way a generated script carries it. */
function loadRuntime(): ConditionRuntime {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    'vm',
    'DEFAULT_WAIT_MS',
    `${conditionPrelude}\nreturn { conditionError: ConditionError, patternTimeoutMs: PATTERN_TIMEOUT_MS, matchesText };`,
  ) as (vmModule: typeof vm, waitMs: number) => ConditionRuntime;
  return factory(vm, DEFAULT_WAIT_MS);
}

const runtime = loadRuntime();

function matches(text: string, pattern: string): boolean {
  return runtime.matchesText(text, {
    operator: 'matches',
    text: pattern,
    isCaseSensitive: true,
  });
}

describe('src/script-generation/domain/condition-prelude.ts', () => {
  describe('patterns', () => {
    it.each([
      ['(.|\\s)*Total$', `${'a \n'.repeat(666)}!`],
      ['(\\d|\\d\\d)*$', `${'1'.repeat(1999)}x`],
      ['(a|a)+$', `${'a'.repeat(1999)}b`],
      ['(.*a){12}$', `${'a'.repeat(1999)}b`],
    ])(
      'stops %s on 2000 characters within the bound and fails the run',
      (pattern, text) => {
        const startedAt = performance.now();
        expect(() => matches(text, pattern)).toThrow(runtime.conditionError);
        expect(() => matches(text, pattern)).toThrow(
          `took longer than ${String(runtime.patternTimeoutMs)} ms`,
        );
        expect(performance.now() - startedAt).toBeLessThan(SLOW_RUNNER_MS);
      },
    );

    it('matches a bounded pattern as a regular expression would', () => {
      expect(matches('Total: 12', '^Total: \\d+$')).toBe(true);
      expect(matches('Subtotal: 12', '^Total')).toBe(false);
      expect(
        runtime.matchesText('TOTAL', {
          operator: 'matches',
          text: '^total$',
          isCaseSensitive: false,
        }),
      ).toBe(true);
    });
  });
});
