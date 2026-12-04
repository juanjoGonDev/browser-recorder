import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type {
  LibraryScreen,
  NewRecordingScreen,
} from '../../../src/tui/domain/app-state.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import {
  BRAVE_CHOICE,
  BUNDLED_CHOICE,
} from '../../support/browser-fixtures.ts';
import {
  PRODUCTION_BROWSER_VIEWS,
  validEntry,
} from '../../support/tui-fixtures.ts';

const OPERA_CHOICE = {
  browserId: 'opera',
  profileMode: 'managed',
  sourceProfile: null,
} as const;

function setup() {
  const fake = createFakeServices();
  fake.browsers = PRODUCTION_BROWSER_VIEWS;
  const store = createAppStore();
  const controller = createTuiController({
    services: fake.services,
    store,
    timers: createFakeTimers(createFakeClock(1000)),
  });
  async function press(...keys: KeyPress[]): Promise<void> {
    for (const key of keys) await controller.handleKey(key);
  }
  async function type(text: string): Promise<void> {
    for (const character of text) await controller.handleKey(char(character));
  }
  return { fake, store, controller, press, type };
}

type Harness = ReturnType<typeof setup>;

async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

async function startRecordingWith(
  harness: Harness,
  ...extraKeys: KeyPress[]
): Promise<void> {
  await harness.controller.start();
  await harness.press(named('return'));
  await harness.type('Demo');
  await harness.press(named('tab'), named('tab'), ...extraKeys);
  await harness.press(named('return'));
}

async function openChangeBrowser(harness: Harness): Promise<LibraryScreen> {
  await harness.controller.start();
  await harness.press(named('down'), named('return'));
  await harness.press(char('b'));
  await settle();
  return harness.store.getState().screen as LibraryScreen;
}

describe('bundled Chromium as the default over the production catalogue order', () => {
  it('preselects the bundled browser on the create form', async () => {
    const harness = setup();
    await startRecordingWith(harness);
    expect(harness.fake.startRequests[0]?.browser).toEqual(BUNDLED_CHOICE);
  });

  it('keeps an installed browser selectable after the bundled one', async () => {
    const harness = setup();
    await startRecordingWith(harness, named('right'));
    expect(harness.fake.startRequests[0]?.browser).toEqual(BRAVE_CHOICE);
  });

  it('preselects the bundled browser when the recording browser is gone', async () => {
    const harness = setup();
    harness.fake.entries = [
      validEntry('alpha', 'Alpha', { browser: OPERA_CHOICE }),
    ];
    const screen = await openChangeBrowser(harness);
    expect(screen.mode).toMatchObject({
      kind: 'change-browser',
      browserIndex: 0,
      profileIndex: 0,
    });
    await harness.press(named('return'));
    expect(harness.fake.changedBrowsers).toEqual([
      { slug: 'alpha', choice: BUNDLED_CHOICE },
    ]);
  });

  it('preselects the first installed browser after a failed install', async () => {
    const harness = setup();
    harness.fake.environment = () =>
      Promise.resolve({ kind: 'failed', manualCommand: 'cmd', exitCode: 1 });
    await harness.controller.start();
    await harness.press(char('m'), named('return'));
    await settle();
    const form = harness.store.getState().screen as NewRecordingScreen;
    expect(form.browsers?.map((view) => view.browserId)).toEqual([
      'brave',
      'chrome',
    ]);
    await harness.type('Demo');
    await harness.press(named('return'));
    expect(harness.fake.startRequests[0]?.browser).toEqual(BRAVE_CHOICE);
  });
});
