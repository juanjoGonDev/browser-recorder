import { lstatSync, writeFileSync } from 'node:fs';
import path from 'node:path';

import { evidencePrelude } from '../../src/script-generation/domain/evidence-prelude.ts';
import { settlePrelude } from '../../src/script-generation/domain/settle-prelude.ts';
import { tabsPrelude } from '../../src/script-generation/domain/tabs-prelude.ts';

export interface FakeSession {
  readonly send: (
    method: string,
    params?: Record<string, unknown>,
  ) => Promise<unknown>;
  readonly detach: () => Promise<void>;
}

export interface EvidenceContext {
  readonly pages: () => object[];
  readonly on: (event: string, handler: (page: object) => void) => void;
  readonly newCDPSession: (page: object) => Promise<FakeSession>;
}

export interface EvidenceSettings {
  readonly tabs: object;
  readonly runDir: string | undefined;
  readonly print: (line: string) => void;
  readonly timeoutMs?: number;
}

export interface Evidence {
  readonly capture: () => Promise<void>;
}

export interface TabsLike {
  readonly start: () => void;
  readonly of: (page: object) => number;
}

export interface EvidencePreludeModule {
  readonly createEvidence: (
    context: EvidenceContext,
    settings: EvidenceSettings,
  ) => Evidence;
  readonly createTabs: (context: EvidenceContext) => TabsLike;
}

export type WriteFile = typeof writeFileSync;

/**
 * Evaluates the evidence runtime the way a generated script carries it: the
 * node bindings the script imports are passed in, so a test can watch writes.
 */
export function loadEvidencePrelude(
  write: WriteFile = writeFileSync,
): EvidencePreludeModule {
  const source = [settlePrelude, tabsPrelude, evidencePrelude].join('\n');
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    'path',
    'lstatSync',
    'writeFileSync',
    `${source}\nreturn { createEvidence, createTabs };`,
  ) as (...bindings: unknown[]) => EvidencePreludeModule;
  return factory(path, lstatSync, write);
}
