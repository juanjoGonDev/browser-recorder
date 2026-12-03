import { describe, expect, it } from 'vitest';
import { suggestLabel } from '../../../src/certificate-vault/domain/suggest-label.ts';

describe('src/certificate-vault/domain/suggest-label.ts', () => {
  it('joins the given name and surname', () => {
    expect(suggestLabel('GN=ANA\nSN=GARCIA LOPEZ\nCN=whatever', [])).toBe(
      'ANA GARCIA LOPEZ',
    );
  });

  it('removes a trailing identifier from the CN', () => {
    expect(suggestLabel('CN=GARCIA LOPEZ ANA - 12345678Z', [])).toBe(
      'GARCIA LOPEZ ANA',
    );
    expect(suggestLabel('CN=GARCIA LOPEZ ANA - NIF 12345678Z', [])).toBe(
      'GARCIA LOPEZ ANA',
    );
    expect(suggestLabel('CN=GARCIA ANA - X1234567L', [])).toBe('GARCIA ANA');
  });

  it('never lets an identifier through', () => {
    expect(suggestLabel('GN=ANA\nSN=12345678Z\nCN=ANA - 12345678Z', [])).toBe(
      'ANA',
    );
    expect(suggestLabel('CN=12345678Z\nO=ACME', [])).toBe('ACME');
    expect(suggestLabel('CN=ANA 12345678Z extra\nO=ACME', [])).toBe('ACME');
  });

  it('keeps a plain CN and words that merely look long', () => {
    expect(suggestLabel('CN=localhost', [])).toBe('localhost');
    expect(suggestLabel('CN=Certificates', [])).toBe('Certificates');
  });

  it('falls back to the organization, then to Certificate', () => {
    expect(suggestLabel('O=ACME', [])).toBe('ACME');
    expect(suggestLabel('C=ES', [])).toBe('Certificate');
    expect(suggestLabel('', [])).toBe('Certificate');
  });

  it('appends (2), (3) on collisions, ignoring case', () => {
    const subject = 'GN=ANA\nSN=GARCIA LOPEZ';

    expect(suggestLabel(subject, ['ana garcia lopez'])).toBe(
      'ANA GARCIA LOPEZ (2)',
    );
    expect(
      suggestLabel(subject, ['ANA GARCIA LOPEZ', 'ana garcia lopez (2)']),
    ).toBe('ANA GARCIA LOPEZ (3)');
  });

  it('truncates so the suffix still fits in 60 characters', () => {
    const long = 'N'.repeat(80);

    expect(suggestLabel(`CN=${long}`, [])).toHaveLength(60);
    const collided = suggestLabel(`CN=${long}`, ['N'.repeat(60)]);
    expect(collided).toHaveLength(60);
    expect(collided.endsWith(' (2)')).toBe(true);
  });

  it('drops control characters from the suggestion', () => {
    expect(suggestLabel('CN=Bad\u0007Name', [])).toBe('BadName');
  });
});
