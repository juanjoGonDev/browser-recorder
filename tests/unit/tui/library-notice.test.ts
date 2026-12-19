import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { LibraryScreen } from '../../../src/tui/domain/app-state.ts';
import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import { renderLibraryScreen } from '../../../src/tui/render/screens/library-screen.ts';
import { plainContext } from '../../support/render-context.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

const NOTICE = certificateRequestNotice([
  'https://a.test',
  'https://b.test',
  'https://c.test',
]) as string;

function screen(overrides: Partial<LibraryScreen> = {}): LibraryScreen {
  return {
    kind: 'library',
    entries: [validEntry('a', 'Alpha'), validEntry('b', 'Beta')],
    cursor: { selected: 0, top: 0 },
    mode: { kind: 'browse' },
    error: null,
    certificateNotice: null,
    timing: RECORDED_TIMING,
    ...overrides,
  };
}

const context = plainContext({ width: 80 });

describe('src/tui/render/screens/library-screen.ts certificate notice', () => {
  it('shows the notice as a wrapped warning right under the status line', () => {
    const { body } = renderLibraryScreen(
      screen({ certificateNotice: NOTICE }),
      context,
    );
    const noticeLines: string[] = [];
    for (const line of body.slice(2)) {
      if (!line.startsWith('! ') && !line.startsWith('  ')) break;
      noticeLines.push(line);
    }
    expect(noticeLines.length).toBeGreaterThan(1);
    expect(noticeLines[0]?.startsWith('! https://a.test, ')).toBe(true);
    expect(noticeLines.join(' ').replace(/\s+/gu, ' ')).toContain(
      'Import one under Certificates, then assign it with c in the Library.',
    );
    for (const line of body) expect(cellWidth(line)).toBeLessThanOrEqual(80);
  });

  it('adds nothing without a notice', () => {
    const { body } = renderLibraryScreen(screen(), context);
    expect(body.some((line) => line.startsWith('! '))).toBe(false);
    expect(body).toHaveLength(2 + 2);
  });

  it('keeps the rows after the notice and the notice off a recording row', () => {
    const plain = renderLibraryScreen(screen(), context).body;
    const noted = renderLibraryScreen(
      screen({ certificateNotice: NOTICE }),
      context,
    ).body;
    expect(noted.slice(-2)).toEqual(plain.slice(-2));
  });

  it('shows the notice on an empty library too', () => {
    const { body } = renderLibraryScreen(
      screen({ entries: [], certificateNotice: NOTICE }),
      context,
    );
    expect(body.join(' ').replace(/\s+/gu, ' ')).toContain(
      'asked for a client certificate',
    );
  });
});
