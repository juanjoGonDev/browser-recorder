import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');
const FIXTURES = path.join(ROOT, 'tests', 'fixtures', 'certificates');
const AIA_FILES = [
  'aia-root.pem',
  'aia-intermediate.cer',
  'aia-impostor.cer',
  'aia-leaf.cer',
  'aia-server.p12',
] as const;
const FORGED_FILES = [
  'aia-forged-root.pem',
  'aia-forged-intermediate.cer',
  'aia-forged-impostor.cer',
  'aia-forged-leaf.cer',
] as const;
const ALL_AIA_FILES = [...AIA_FILES, ...FORGED_FILES];

function read(file: string): string {
  return readFileSync(file, 'utf8');
}

describe('tests/fixtures/certificates AIA set', () => {
  const readme = read(path.join(FIXTURES, 'README.md'));

  it('is committed in full', () => {
    expect(
      ALL_AIA_FILES.filter((file) => !existsSync(path.join(FIXTURES, file))),
    ).toEqual([]);
  });

  it('is documented: every aia file and the fixed port are in the README', () => {
    const present = readdirSync(FIXTURES).filter((file) =>
      file.startsWith('aia-'),
    );
    expect([...present].sort()).toEqual([...ALL_AIA_FILES].sort());
    for (const file of present) expect(readme).toContain(`\`${file}\``);
    expect(readme).toContain('29391');
  });

  it('marks DER certificates as binary so line endings are never rewritten', () => {
    expect(read(path.join(ROOT, '.gitattributes'))).toMatch(
      /^\*\.cer\s+binary$/m,
    );
  });

  it('keeps the leaf-only server bundle apart from the CA files', () => {
    expect(readme).toContain('leaf only');
    expect(readme).toContain('36500');
  });
});
