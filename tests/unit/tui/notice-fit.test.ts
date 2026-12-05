import { describe, expect, it } from 'vitest';

import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';
import { fitNotice } from '../../../src/tui/render/notice-fit.ts';
import { plainContext } from '../../support/render-context.ts';

const ORIGINS = Array.from(
  { length: 12 },
  (_, index) => `https://site${String(index)}.example.test`,
);
const NOTICE = certificateRequestNotice(ORIGINS) as string;
const NARROW = plainContext({ width: 36 });

describe('src/tui/render/notice-fit.ts', () => {
  it('returns the whole notice when it fits the rows', () => {
    const lines = fitNotice('Plain notice.', 3, NARROW);
    expect(lines).toEqual(['! Plain notice.']);
  });

  it('cuts the origins and keeps the advice when the rows run short', () => {
    const lines = fitNotice(NOTICE, 4, NARROW);
    expect(lines).toHaveLength(4);
    expect(lines.join(' ')).toContain('https://site0');
    expect(lines.join(' ').replace(/\s+/gu, ' ')).toContain(
      'assign it with c in the Library.',
    );
    expect(lines.join(' ')).toContain('…');
  });

  it('keeps more origins when there are more rows', () => {
    const four = fitNotice(NOTICE, 4, NARROW).join(' ');
    const six = fitNotice(NOTICE, 6, NARROW).join(' ');
    expect(six.length).toBeGreaterThan(four.length);
  });

  it('keeps the whole advice even when the rows are fewer than it needs', () => {
    const lines = fitNotice(NOTICE, 2, NARROW);
    expect(lines.length).toBeGreaterThan(2);
    expect(lines.join(' ').replace(/\s+/gu, ' ')).toContain(
      'Import one under Certificates, then assign it with c in the Library.',
    );
  });

  it('cuts every origin when only the advice fits', () => {
    const lines = fitNotice(NOTICE, 2, NARROW);
    expect(lines.join(' ')).not.toContain('https://');
  });

  it('shows nothing without rows', () => {
    expect(fitNotice(NOTICE, 0, NARROW)).toEqual([]);
  });

  it('cuts a notice that does not end with the advice', () => {
    const lines = fitNotice('word '.repeat(60), 2, NARROW);
    expect(lines).toHaveLength(2);
    expect(lines.at(-1)).toContain('…');
  });
});
