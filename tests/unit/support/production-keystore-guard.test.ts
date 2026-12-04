import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const TESTS_ROOT = path.resolve(import.meta.dirname, '..', '..');
const SELF = path.basename(import.meta.filename);
const PRODUCTION_CALL =
  /createProduction(?:Deps|Services|ReplayCommandServices)\(/gu;

function testFilesUnder(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return testFilesUnder(full);
    return entry.name.endsWith('.ts') && entry.name !== SELF ? [full] : [];
  });
}

/** The text between the parentheses of the call that starts at `open`. */
function argumentsAt(source: string, open: number): string {
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === '(') depth += 1;
    if (source[index] === ')') depth -= 1;
    if (depth === 0) return source.slice(open, index + 1);
  }
  return source.slice(open);
}

/** Calls that would wire the developer's real OS keystore in a test. */
function callsWithoutMemoryKeyStore(file: string): string[] {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(PRODUCTION_CALL)].flatMap((match) => {
    const open = match.index + match[0].length - 1;
    const text = argumentsAt(source, open);
    const isInline = text.startsWith('({');
    const isSafe = isInline
      ? /keyStore\b/u.test(text)
      : /keyStore\b/u.test(source);
    return isSafe ? [] : [`${path.relative(TESTS_ROOT, file)}: ${match[0]}`];
  });
}

describe('tests that build the production composition', () => {
  it('always inject a memory key store, never the real OS one', () => {
    const offenders = testFilesUnder(TESTS_ROOT).flatMap(
      callsWithoutMemoryKeyStore,
    );
    expect(offenders).toStrictEqual([]);
  });

  it('finds the production calls it is meant to guard', () => {
    const calls = testFilesUnder(TESTS_ROOT).flatMap((file) => [
      ...readFileSync(file, 'utf8').matchAll(PRODUCTION_CALL),
    ]);
    expect(calls.length).toBeGreaterThan(5);
  });
});
