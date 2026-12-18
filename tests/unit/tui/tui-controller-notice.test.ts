import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import type { AppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import { certificateView, validEntry } from '../../support/tui-fixtures.ts';

const NOTICE = 'https://secure.test asked for a client certificate.';

function setup() {
  const fake = createFakeServices();
  const inner = createAppStore();
  const dispatched: AppAction[] = [];
  const store: AppStore = {
    ...inner,
    dispatch: (action) => {
      dispatched.push(action);
      inner.dispatch(action);
    },
  };
  const controller = createTuiController({
    services: fake.services,
    store,
    timers: createFakeTimers(createFakeClock(1000)),
  });
  async function press(...keys: KeyPress[]): Promise<void> {
    for (const key of keys) await controller.handleKey(key);
  }
  return { fake, store, dispatched, press, controller };
}

type Harness = ReturnType<typeof setup>;

async function openLibraryWithNotice(harness: Harness): Promise<void> {
  harness.fake.entries = [validEntry('demo', 'Demo')];
  harness.fake.certificates = [certificateView('a', 'Alpha')];
  await harness.controller.start();
  await harness.press(named('down'), named('return'));
  harness.store.dispatch({ type: 'library-notice', message: NOTICE });
  harness.store.dispatch({ type: 'library-notice-drawn' });
}

function noticeOf(harness: Harness): string | null | undefined {
  const { screen } = harness.store.getState();
  return screen.kind === 'library' ? screen.certificateNotice : undefined;
}

const noticeActions = (harness: Harness): AppAction[] =>
  harness.dispatched.filter((action) => action.type === 'library-notice');

describe('src/tui/application/tui-controller.ts library notice', () => {
  it('clears the notice on a key and still performs the key', async () => {
    const harness = setup();
    await openLibraryWithNotice(harness);
    expect(noticeOf(harness)).toBe(NOTICE);
    await harness.press(char('c'));
    expect(noticeOf(harness)).toBeNull();
    expect(harness.store.getState().screen).toMatchObject({
      kind: 'library',
      mode: { kind: 'assign-certificate', slug: 'demo' },
    });
  });

  it('lets Escape leave the library while closing the notice', async () => {
    const harness = setup();
    await openLibraryWithNotice(harness);
    await harness.press(named('escape'));
    expect(harness.store.getState().screen.kind).toBe('main-menu');
  });

  it('closes the notice even on a key that means nothing', async () => {
    const harness = setup();
    await openLibraryWithNotice(harness);
    await harness.press(char('z'));
    expect(noticeOf(harness)).toBeNull();
    expect(harness.store.getState().screen.kind).toBe('library');
  });

  it('dispatches nothing extra when there is no notice', async () => {
    const harness = setup();
    harness.fake.entries = [validEntry('demo', 'Demo')];
    await harness.controller.start();
    await harness.press(named('down'), named('return'));
    await harness.press(char('z'), named('down'), char('c'), named('escape'));
    expect(noticeActions(harness)).toEqual([]);
  });

  it('dispatches the clear once per notice, not once per key', async () => {
    const harness = setup();
    await openLibraryWithNotice(harness);
    await harness.press(char('z'), char('z'), char('z'));
    expect(
      noticeActions(harness).filter(
        (action) => action.type === 'library-notice' && action.message === null,
      ),
    ).toHaveLength(1);
  });

  it('keeps a notice that no frame has drawn, whatever the key', async () => {
    const harness = setup();
    await openLibraryWithNotice(harness);
    const fresh = 'https://other.test asked for a client certificate.';
    harness.store.dispatch({ type: 'library-notice', message: fresh });
    await harness.press(char('z'), named('down'));
    expect(noticeOf(harness)).toBe(fresh);
    harness.store.dispatch({ type: 'library-notice-drawn' });
    await harness.press(char('z'));
    expect(noticeOf(harness)).toBeNull();
  });
});

describe('src/tui/application/tui-controller.ts pending notice on leaving', () => {
  const leavingKeys: readonly [string, KeyPress][] = [
    ['Escape', named('escape')],
    ['n', char('n')],
    ['Enter', named('return')],
    ['p', char('p')],
    ['t', char('t')],
  ];

  async function pendingThenReopen(
    harness: Harness,
    key: KeyPress,
  ): Promise<void> {
    harness.fake.entries = [validEntry('demo', 'Demo')];
    await harness.controller.start();
    await harness.press(named('down'), named('return'));
    harness.store.dispatch({ type: 'library-notice', message: NOTICE });
    await harness.press(key);
    await harness.controller.refreshLibrary();
    harness.store.dispatch({ type: 'navigate', target: 'library' });
  }

  it.each(leavingKeys)(
    'keeps a notice no frame has drawn when %s leaves the library',
    async (_name, key) => {
      const harness = setup();
      await pendingThenReopen(harness, key);
      expect(noticeOf(harness)).toBe(NOTICE);
      expect(harness.store.getState().screen).toMatchObject({
        kind: 'library',
        isNoticeDrawn: false,
      });
    },
  );

  it('closes the reopened notice only after a frame drew it', async () => {
    const harness = setup();
    await pendingThenReopen(harness, named('escape'));
    await harness.press(char('z'));
    expect(noticeOf(harness)).toBe(NOTICE);
    harness.store.dispatch({ type: 'library-notice-drawn' });
    await harness.press(char('z'));
    expect(noticeOf(harness)).toBeNull();
  });

  it('does not bring back a notice that a frame drew and a key closed', async () => {
    const harness = setup();
    await openLibraryWithNotice(harness);
    await harness.press(named('escape'));
    harness.store.dispatch({ type: 'navigate', target: 'library' });
    expect(noticeOf(harness)).toBeNull();
  });
});
