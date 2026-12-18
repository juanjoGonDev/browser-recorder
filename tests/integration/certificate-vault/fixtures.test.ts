import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const fixtureFolder = resolve(
  import.meta.dirname,
  '../../fixtures/certificates',
);

const attributeOf = (file: string): string =>
  execFileSync(
    'git',
    ['check-attr', 'binary', '--', `tests/fixtures/certificates/${file}`],
    {
      cwd: resolve(import.meta.dirname, '../../..'),
      encoding: 'utf8',
    },
  );

describe('certificate fixtures', () => {
  it('marks PKCS#12 files as binary so line-ending rules never rewrite them', () => {
    expect(attributeOf('client-modern.p12')).toContain('binary: set');
    expect(attributeOf('client-legacy.p12')).toContain('binary: set');
  });

  it('commits no plaintext private key', () => {
    for (const file of ['ca.pem', 'README.md']) {
      expect(readFileSync(resolve(fixtureFolder, file), 'utf8')).not.toContain(
        'PRIVATE KEY-----\n',
      );
    }
  });
});
