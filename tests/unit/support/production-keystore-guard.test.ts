import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  callsWithoutMemoryKeyStore,
  countProductionCalls,
} from '../../support/production-keystore-scan.ts';

const TESTS_ROOT = path.resolve(import.meta.dirname, '..', '..');
const SCANNER_FILES = new Set([
  'production-keystore-guard.test.ts',
  'production-keystore-scan.test.ts',
]);

function testFilesUnder(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return testFilesUnder(full);
    const isScanned =
      entry.name.endsWith('.ts') && !SCANNER_FILES.has(entry.name);
    return isScanned ? [full] : [];
  });
}

describe('tests that build the production composition', () => {
  it('always inject a memory key store, never the real OS one', () => {
    const offenders = testFilesUnder(TESTS_ROOT).flatMap((file) =>
      callsWithoutMemoryKeyStore(readFileSync(file, 'utf8')).map(
        (call) => `${path.relative(TESTS_ROOT, file)}: ${call}`,
      ),
    );
    expect(offenders).toStrictEqual([]);
  });

  it('finds the production calls it is meant to guard', () => {
    const calls = testFilesUnder(TESTS_ROOT).reduce(
      (total, file) => total + countProductionCalls(readFileSync(file, 'utf8')),
      0,
    );
    expect(calls).toBeGreaterThan(5);
  });
});
