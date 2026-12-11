import { describe, expect, it } from 'vitest';

import { serializeHandoffLine } from '../../../src/replay/domain/certificate-handoff.ts';

describe('src/replay/domain/certificate-handoff.ts', () => {
  it('renders the versioned single-line contract', () => {
    const line = serializeHandoffLine({
      label: 'FNMT',
      pfxBase64: 'QUJD',
      passphrase: 'p',
      origins: ['https://a.test'],
      extraCaCertificates: ['PEM-A', 'PEM-B'],
    });
    expect(line).toBe(
      '{"version":1,"certificate":{"label":"FNMT","pfx":"QUJD","passphrase":"p","origins":["https://a.test"],"extraCaCertificates":["PEM-A","PEM-B"]}}\n',
    );
  });

  it('serializes an empty extra CA list as an empty array', () => {
    const line = serializeHandoffLine({
      label: 'FNMT',
      pfxBase64: 'QUJD',
      passphrase: 'p',
      origins: ['https://a.test'],
      extraCaCertificates: [],
    });
    expect(line).toContain('"extraCaCertificates":[]');
  });

  it('keeps a newline inside a value from splitting the line', () => {
    const line = serializeHandoffLine({
      label: 'a\nb',
      pfxBase64: 'QUJD',
      passphrase: 'line1\nline2\r\n',
      origins: ['https://a.test', 'https://b.test'],
      extraCaCertificates: ['-----BEGIN CERTIFICATE-----\nAAAA\n'],
    });
    expect(line.indexOf('\n')).toBe(line.length - 1);
    const parsed = JSON.parse(line) as {
      certificate: { passphrase: string; origins: string[] };
    };
    expect(parsed.certificate.passphrase).toBe('line1\nline2\r\n');
    expect(parsed.certificate.origins).toStrictEqual([
      'https://a.test',
      'https://b.test',
    ]);
  });
});
