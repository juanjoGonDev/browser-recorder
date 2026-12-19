import { describe, expect, it } from 'vitest';

import { describeVaultFailure } from '../../../src/composition/certificate-messages.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type {
  AppState,
  LibraryScreen,
} from '../../../src/tui/domain/app-state.ts';
import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';
import { drawnTags, REQUIRED } from '../../../src/tui/render/fit-body.ts';
import { isNoticeDrawn } from '../../../src/tui/render/render-app.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

const HOME = '/Users/juanjogonzalez';
const KEY_MISSING = describeVaultFailure(
  { kind: 'key-missing' },
  {
    platform: 'darwin',
    homeFolder: HOME,
    vaultFolder: `${HOME}/Library/Application Support/browser-recorder/certificates`,
  },
);
const NOTICE = certificateRequestNotice(['https://secure.test']);

function libraryOn(overrides: Partial<LibraryScreen>): AppState {
  return {
    ...initialState(),
    screen: {
      kind: 'library',
      entries: [
        validEntry('checkout', 'Checkout AEAT'),
        validEntry('invoices', 'Invoices'),
      ],
      cursor: { selected: 0, top: 0 },
      mode: { kind: 'browse' },
      error: null,
      certificateNotice: NOTICE,
      timing: RECORDED_TIMING,
      ...overrides,
    },
  };
}

function libraryOf(state: AppState): LibraryScreen {
  if (state.screen.kind !== 'library') throw new Error('not the library');
  return state.screen;
}

describe('src/tui/render/fit-body.ts drawnTags', () => {
  const blocks = [
    { lines: ['a', 'b'], rank: REQUIRED },
    { lines: ['n1', 'n2'], rank: 3, tag: 'notice' },
    { lines: ['x'], rank: 1, tag: 'other' },
  ];

  it('names the tagged blocks that the fitted body keeps', () => {
    expect([...drawnTags(blocks, 5)].sort()).toEqual(['notice', 'other']);
  });

  it('leaves out a tagged block that was dropped', () => {
    expect([...drawnTags(blocks, 3)]).toEqual(['other']);
    expect([...drawnTags(blocks, 2)]).toEqual([]);
  });

  it('counts a block that kept a smaller form as drawn', () => {
    const withForm = [
      { lines: ['a'], rank: REQUIRED },
      {
        lines: ['n1', 'n2', 'n3'],
        rank: 3,
        tag: 'notice',
        forms: [{ lines: ['n'], rank: 2 }],
      },
    ];
    expect([...drawnTags(withForm, 2)]).toEqual(['notice']);
  });
});

describe('src/tui/render/render-app.ts isNoticeDrawn', () => {
  it('is true when the frame has room for the notice', () => {
    expect(isNoticeDrawn(libraryOn({}), { columns: 80, rows: 24 }, false)).toBe(
      true,
    );
  });

  it('is true on an empty Library that shows the notice', () => {
    const state = libraryOn({ entries: [] });
    expect(isNoticeDrawn(state, { columns: 40, rows: 10 }, false)).toBe(true);
  });

  it('is false when the vault error and the selected row fill 40x10', () => {
    const state = libraryOn({ error: KEY_MISSING });
    expect(isNoticeDrawn(state, { columns: 40, rows: 10 }, false)).toBe(false);
  });

  it('is false on a terminal too small for any frame', () => {
    expect(isNoticeDrawn(libraryOn({}), { columns: 30, rows: 8 }, false)).toBe(
      false,
    );
  });

  it('is false without a notice and on other screens', () => {
    const size = { columns: 80, rows: 24 };
    expect(
      isNoticeDrawn(libraryOn({ certificateNotice: null }), size, false),
    ).toBe(false);
    expect(isNoticeDrawn(initialState(), size, false)).toBe(false);
  });
});

describe('src/tui/domain/reduce-library.ts notice drawn', () => {
  it('marks the notice as drawn, and a new notice starts undrawn', () => {
    const drawn = appReducer(libraryOn({}), { type: 'library-notice-drawn' });
    expect(libraryOf(drawn).isNoticeDrawn).toBe(true);
    const next = appReducer(drawn, {
      type: 'library-notice',
      message: 'Another notice.',
    });
    expect(libraryOf(next).isNoticeDrawn).toBe(false);
  });

  it('returns the same state when there is nothing to mark', () => {
    const drawn = appReducer(libraryOn({}), { type: 'library-notice-drawn' });
    expect(appReducer(drawn, { type: 'library-notice-drawn' })).toBe(drawn);
    const bare = libraryOn({ certificateNotice: null });
    expect(appReducer(bare, { type: 'library-notice-drawn' })).toBe(bare);
    const menu = initialState();
    expect(appReducer(menu, { type: 'library-notice-drawn' })).toBe(menu);
  });
});
