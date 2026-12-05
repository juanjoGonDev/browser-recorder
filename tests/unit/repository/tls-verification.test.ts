import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const SOURCE = path.join(ROOT, 'src');
const PROBE = 'src/server-trust/adapters/node-tls-chain-probe.ts';

const DISABLED_VERIFICATION = /rejectUnauthorized\s*[:=]\s*false/u;
const ENVIRONMENT_SWITCH = /NODE_TLS_REJECT_UNAUTHORIZED/u;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    return entry.isDirectory() ? sourceFiles(full) : [full];
  });
}

function filesMatching(pattern: RegExp): string[] {
  return sourceFiles(SOURCE)
    .filter((file) => pattern.test(readFileSync(file, 'utf8')))
    .map((file) => path.relative(ROOT, file).split(path.sep).join('/'))
    .sort();
}

describe('server verification is never disabled', () => {
  it('recognizes the ways of switching verification off', () => {
    expect(DISABLED_VERIFICATION.test('{ rejectUnauthorized: false }')).toBe(
      true,
    );
    expect(
      DISABLED_VERIFICATION.test('options.rejectUnauthorized = false'),
    ).toBe(true);
    expect(DISABLED_VERIFICATION.test('rejectUnauthorized: true')).toBe(false);
    expect(
      ENVIRONMENT_SWITCH.test("env.NODE_TLS_REJECT_UNAUTHORIZED = '0'"),
    ).toBe(true);
    expect(ENVIRONMENT_SWITCH.test('NODE_EXTRA_CA_CERTS')).toBe(false);
  });

  it('scans the whole source tree, probe included', () => {
    const files = sourceFiles(SOURCE).map((file) =>
      path.relative(ROOT, file).split(path.sep).join('/'),
    );
    expect(files.length).toBeGreaterThan(100);
    expect(files).toContain(PROBE);
  });

  it('turns verification off only in the chain probe', () => {
    expect(filesMatching(DISABLED_VERIFICATION)).toEqual([PROBE]);
  });

  it('never touches NODE_TLS_REJECT_UNAUTHORIZED', () => {
    expect(filesMatching(ENVIRONMENT_SWITCH)).toEqual([]);
  });
});
