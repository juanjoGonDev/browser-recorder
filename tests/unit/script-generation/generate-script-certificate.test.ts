import { describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import {
  BASIC_RECORDING,
  recordingOf,
} from '../../support/golden-recordings.ts';
import { checkModuleSyntax } from '../../support/node-check.ts';

const ID = 'c0ffee00-1234-4abc-9def-0123456789ab';
const ORIGIN = 'https://sede.example-tax.test';
const ASSIGNED = recordingOf(BASIC_RECORDING.events, {
  certificate: { id: ID, origins: [ORIGIN, 'https://second.example.test'] },
});

describe('src/script-generation/domain/generate-script.ts (certificate)', () => {
  it('leaves an unassigned script without node:tls or the certificate prelude', () => {
    const script = generateScript(BASIC_RECORDING);
    expect(script).not.toContain('node:tls');
    expect(script).not.toContain('readClientCertificates');
    expect(script).not.toContain('withClientCertificates');
  });

  it('names the CA list API but carries no certificate text, assigned or not', () => {
    const assigned = generateScript(ASSIGNED);
    expect(assigned).toContain('setDefaultCACertificates');
    expect(assigned).not.toContain('BEGIN CERTIFICATE');
    expect(generateScript(BASIC_RECORDING)).not.toContain(
      'setDefaultCACertificates',
    );
  });

  it('emits the import, the prelude and the wrapped launch when assigned', () => {
    const script = generateScript(ASSIGNED);
    expect(script).toContain("import tls from 'node:tls';");
    expect(script).toContain('async function readClientCertificates(');
    expect(script).toContain(
      'const certificates = await readClientCertificates();',
    );
    expect(script).toContain(
      'openContext(withClientCertificates(chromium, certificates),',
    );
  });

  it('reads the hand-off before anything opens a browser', () => {
    const script = generateScript(ASSIGNED);
    const read = script.indexOf('await readClientCertificates()');
    expect(read).toBeGreaterThan(-1);
    expect(read).toBeLessThan(script.indexOf('await openContext('));
  });

  it('contains no id, origin, label, CN or secret', () => {
    const script = generateScript(ASSIGNED);
    for (const leaked of [
      ID,
      'example-tax',
      'second.example',
      'FNMT',
      'BROWSER RECORDER TEST',
      'test-modern',
    ]) {
      expect(script).not.toContain(leaked);
    }
  });

  it('is valid module syntax', () => {
    expect(checkModuleSyntax(generateScript(ASSIGNED)).isValid).toBe(true);
  });
});
