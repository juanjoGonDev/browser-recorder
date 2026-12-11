import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';

const NOTICE = 'https://secure.test asked for a client certificate.';

function library(isNoticeDrawn: boolean, notice: string | null): AppState {
  return {
    ...initialState(),
    screen: {
      kind: 'library',
      entries: [],
      cursor: { selected: 0, top: 0 },
      mode: { kind: 'browse' },
      error: null,
      certificateNotice: notice,
      isNoticeDrawn,
      timing: RECORDED_TIMING,
    },
  };
}

function noticeOf(state: AppState): string | null | undefined {
  return state.screen.kind === 'library'
    ? state.screen.certificateNotice
    : undefined;
}

describe('src/tui/domain/pending-notice.ts', () => {
  it('parks an undrawn notice when the Library is left and restores it undrawn', () => {
    const left = appReducer(library(false, NOTICE), {
      type: 'navigate',
      target: 'certificates',
    });
    expect(left.pendingCertificateNotice).toBe(NOTICE);
    const back = appReducer(left, { type: 'navigate', target: 'library' });
    expect(noticeOf(back)).toBe(NOTICE);
    expect(back.pendingCertificateNotice).toBeNull();
    expect(back.screen).toMatchObject({ isNoticeDrawn: false });
  });

  it('keeps the notice through several screens before the Library returns', () => {
    const away = appReducer(
      appReducer(library(false, NOTICE), {
        type: 'navigate',
        target: 'main-menu',
      }),
      { type: 'navigate', target: 'new-recording' },
    );
    const back = appReducer(away, { type: 'navigate', target: 'library' });
    expect(noticeOf(back)).toBe(NOTICE);
  });

  it('keeps an undrawn notice when the Library reopens itself', () => {
    const again = appReducer(library(false, NOTICE), {
      type: 'navigate',
      target: 'library',
    });
    expect(noticeOf(again)).toBe(NOTICE);
  });

  it('drops a drawn notice and holds nothing without one', () => {
    const drawn = appReducer(library(true, NOTICE), {
      type: 'navigate',
      target: 'main-menu',
    });
    expect(drawn.pendingCertificateNotice ?? null).toBeNull();
    const plain = appReducer(library(false, null), {
      type: 'navigate',
      target: 'main-menu',
    });
    const back = appReducer(plain, { type: 'navigate', target: 'library' });
    expect(noticeOf(back)).toBeNull();
  });

  it('does not bring a dismissed notice back on a library notice action', () => {
    const cleared = appReducer(library(true, NOTICE), {
      type: 'library-notice',
      message: null,
    });
    expect(noticeOf(cleared)).toBeNull();
  });
});
