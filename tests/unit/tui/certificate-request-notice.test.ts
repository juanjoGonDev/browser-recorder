import { describe, expect, it } from 'vitest';
import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';

const ADVICE =
  'asked for a client certificate. Import one under Certificates, then assign it with c in the Library.';

describe('src/tui/domain/certificate-request-notice.ts', () => {
  it('has nothing to say without requests', () => {
    expect(certificateRequestNotice([])).toBeNull();
  });

  it('names one origin', () => {
    expect(certificateRequestNotice(['https://secure.test'])).toBe(
      `https://secure.test ${ADVICE}`,
    );
  });

  it('joins two origins with "and", in order', () => {
    expect(certificateRequestNotice(['https://b.test', 'https://a.test'])).toBe(
      `https://b.test and https://a.test ${ADVICE}`,
    );
  });

  it('joins three origins with commas and a final "and"', () => {
    expect(
      certificateRequestNotice([
        'https://a.test',
        'https://b.test:8443',
        'https://c.test',
      ]),
    ).toBe(`https://a.test, https://b.test:8443 and https://c.test ${ADVICE}`);
  });
});
