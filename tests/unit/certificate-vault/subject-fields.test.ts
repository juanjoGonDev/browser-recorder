import { describe, expect, it } from 'vitest';
import { parseSubjectFields } from '../../../src/certificate-vault/domain/subject-fields.ts';

describe('src/certificate-vault/domain/subject-fields.ts', () => {
  it('reads GN, SN, CN and O from a multi-line subject', () => {
    const subject = 'C=ES\nO=ACME\nGN=ANA\nSN=GARCIA LOPEZ\nCN=ANA GARCIA';

    expect(parseSubjectFields(subject)).toEqual({
      givenName: 'ANA',
      surname: 'GARCIA LOPEZ',
      commonName: 'ANA GARCIA',
      organization: 'ACME',
    });
  });

  it('keeps the first value of a repeated key and values containing =', () => {
    const subject = 'CN=First\nCN=Second\nO=A=B';

    expect(parseSubjectFields(subject)).toEqual({
      commonName: 'First',
      organization: 'A=B',
    });
  });

  it('ignores unknown keys, blank values and CRLF line ends', () => {
    expect(parseSubjectFields('C=ES\r\nCN=\r\nO=Corp\r\n')).toEqual({
      organization: 'Corp',
    });
    expect(parseSubjectFields('')).toEqual({});
  });
});
