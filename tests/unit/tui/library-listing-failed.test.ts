import { describe, expect, it } from 'vitest';

import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import type {
  AppState,
  LibraryScreen,
} from '../../../src/tui/domain/app-state.ts';
import { certificateRequestNotice } from '../../../src/tui/domain/certificate-request-notice.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { named } from '../../support/keys.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

const MINIMUM = { columns: 40, rows: 10 };
const EACCES =
  "EACCES: permission denied, scandir '/Users/ana/Library/pnpm/global/5/node_modules/browser-recorder/recordings'";
const NOTICE = certificateRequestNotice(['https://secure.test']);

function libraryOn(overrides: Partial<LibraryScreen>): AppState {
  return {
    ...initialState(),
    screen: {
      kind: 'library',
      entries: [],
      cursor: { selected: 0, top: 0 },
      mode: { kind: 'browse' },
      error: null,
      certificateNotice: null,
      timing: RECORDED_TIMING,
      ...overrides,
    },
  };
}

function frameText(state: AppState, size = MINIMUM): string {
  return renderApp(state, size, false)
    .join(' ')
    .replace(/[│╭╮╰╯─]/gu, ' ')
    .replace(/\s+/gu, ' ');
}

function libraryOf(state: AppState): LibraryScreen {
  if (state.screen.kind !== 'library') throw new Error('not the library');
  return state.screen;
}

describe('src/tui/domain/reduce-library.ts failed listing', () => {
  it('records the failure and the error, and a later listing clears the flag', () => {
    const failed = appReducer(libraryOn({}), {
      type: 'library-listing-failed',
      message: EACCES,
    });
    expect(libraryOf(failed)).toMatchObject({
      error: EACCES,
      isListingFailed: true,
    });
    const listed = appReducer(failed, { type: 'library-loaded', entries: [] });
    expect(libraryOf(listed).isListingFailed).toBe(false);
  });

  it('keeps the entries and the cursor when a listing fails', () => {
    const entries = [validEntry('a', 'Alpha'), validEntry('b', 'Beta')];
    const state = libraryOn({
      entries,
      cursor: { selected: 1, top: 0 },
    });
    const failed = appReducer(state, {
      type: 'library-listing-failed',
      message: EACCES,
    });
    expect(libraryOf(failed).entries).toBe(entries);
    expect(libraryOf(failed).cursor).toEqual({ selected: 1, top: 0 });
    expect(frameText(failed, { columns: 80, rows: 24 })).toContain('Beta');
  });

  it('keeps a plain error from claiming that the listing failed', () => {
    const state = appReducer(libraryOn({}), {
      type: 'library-error',
      message: 'Could not rename.',
    });
    expect(libraryOf(state).isListingFailed ?? false).toBe(false);
  });
});

describe('src/tui/render/screens/library-empty-body.ts failed listing', () => {
  it('does not say the library is empty when the listing failed', () => {
    const state = libraryOn({
      error: EACCES,
      isListingFailed: true,
      certificateNotice: NOTICE,
    });
    const text = frameText(state);
    expect(text).not.toContain('No recordings yet.');
    expect(text).not.toContain('Press n to create');
    expect(text).toContain('✖ EACCES: permission denied,');
    expect(text).toContain('see Certificates.');
  });

  it('still says it for a listing that really is empty', () => {
    const text = frameText(libraryOn({ isListingFailed: false }));
    expect(text).toContain('No recordings yet.');
    expect(text).toContain('Press n to create');
  });

  it('says it for an empty library that only has an unrelated error', () => {
    const text = frameText(libraryOn({ error: 'Could not replay.' }));
    expect(text).toContain('No recordings yet.');
  });
});

describe('src/tui/application/library-flow.ts failed listing', () => {
  it('marks the screen when opening the library cannot list the recordings', async () => {
    const fake = createFakeServices();
    fake.entries = [validEntry('demo', 'Demo')];
    const services = {
      ...fake.services,
      library: {
        ...fake.services.library,
        list: () => Promise.reject(new Error(EACCES)),
      },
    };
    const store = createAppStore();
    const controller = createTuiController({
      services,
      store,
      timers: createFakeTimers(createFakeClock(1000)),
    });
    await controller.start();
    await controller.handleKey(named('down'));
    await controller.handleKey(named('return'));
    expect(libraryOf(store.getState())).toMatchObject({
      entries: [],
      isListingFailed: true,
    });
    expect(libraryOf(store.getState()).error).toContain('EACCES');
  });
});

describe('src/tui/application/library-flow.ts listing of an earlier visit', () => {
  it.each(['completes', 'fails'] as const)(
    'keeps the current visit loading when a refresh from an earlier visit %s',
    async (outcome) => {
      const fake = createFakeServices();
      const listings: {
        resolve: (entries: readonly never[]) => void;
        reject: (error: Error) => void;
      }[] = [];
      const services = {
        ...fake.services,
        library: {
          ...fake.services.library,
          list: () =>
            new Promise<readonly never[]>((resolve, reject) => {
              listings.push({ resolve, reject });
            }),
        },
      };
      const store = createAppStore();
      const controller = createTuiController({
        services,
        store,
        timers: createFakeTimers(createFakeClock(1000)),
      });
      await controller.start();
      await controller.handleKey(named('down'));
      const firstVisit = controller.handleKey(named('return'));
      listings[0]?.resolve([]);
      await firstVisit;
      const staleRefresh = controller.refreshLibrary();
      await controller.handleKey(named('escape'));
      await controller.handleKey(named('down'));
      const secondVisit = controller.handleKey(named('return'));
      if (outcome === 'completes') listings[1]?.resolve([]);
      else listings[1]?.reject(new Error(EACCES));
      await staleRefresh;
      const afterStale = libraryOf(store.getState());
      listings[2]?.resolve([]);
      await secondVisit;

      expect(afterStale).toMatchObject({ isLoading: true, error: null });
      expect(libraryOf(store.getState()).isLoading).toBe(false);
    },
  );
});
