import { describe, expect, it } from 'vitest';
import {
  MAX_INSPECTION_OUTPUT_CHARS,
  parseInspectionResult,
} from '../../../src/certificate-vault/domain/inspection-result.ts';

const ok = {
  kind: 'ok',
  subject: 'CN=Someone',
  issuer: 'CN=CA',
  validFrom: '2026-01-01T00:00:00.000Z',
  validTo: '2027-01-01T00:00:00.000Z',
  fingerprint256: 'AA:BB',
};

describe('src/certificate-vault/domain/inspection-result.ts', () => {
  it('parses an ok result and ignores surrounding whitespace', () => {
    expect(parseInspectionResult(`${JSON.stringify(ok)}\n`)).toEqual(ok);
  });

  it('parses the three failure kinds', () => {
    for (const kind of ['wrong-password', 'not-a-certificate', 'unsupported']) {
      expect(parseInspectionResult(JSON.stringify({ kind }))).toEqual({
        kind,
      });
    }
  });

  it('turns garbage, unknown kinds and incomplete ok results into not-a-certificate', () => {
    const failure = { kind: 'not-a-certificate' };

    expect(parseInspectionResult('boom')).toEqual(failure);
    expect(parseInspectionResult('')).toEqual(failure);
    expect(parseInspectionResult('[]')).toEqual(failure);
    expect(parseInspectionResult('{"kind":"surprise"}')).toEqual(failure);
    expect(parseInspectionResult('{"kind":"ok"}')).toEqual(failure);
    expect(
      parseInspectionResult(JSON.stringify({ ...ok, validTo: 'soon' })),
    ).toEqual(failure);
  });

  it('refuses oversize output before parsing it', () => {
    const padded = JSON.stringify({
      ...ok,
      subject: 'x'.repeat(MAX_INSPECTION_OUTPUT_CHARS),
    });

    expect(parseInspectionResult(padded)).toEqual({
      kind: 'not-a-certificate',
    });
  });
});
