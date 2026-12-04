import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

const SIZE = { columns: 80, rows: 24 };

const REPLAY_FAILURES = [
  'The certificate "FNMT personal" is expired. Import a renewed certificate or assign another one.',
  'The certificate assigned to this recording is no longer in the vault. Assign another certificate.',
  'The certificate vault cannot be read. Check the file and try again.',
  'The vault key is missing from the OS keystore, so the certificates cannot be opened.',
  'There is no usable OS keystore on this system, so the certificates cannot be opened.',
  'This Node.js build cannot open legacy certificate files (OpenSSL legacy provider unavailable).',
] as const;

const RECORDING_FAILURES = [
  ...REPLAY_FAILURES,
  'Debug logging is enabled and could expose the certificate: unset DEBUG and try again.',
] as const;

function setup() {
  const fake = createFakeServices();
  const store = createAppStore();
  const controller = createTuiController({
    services: fake.services,
    store,
    timers: createFakeTimers(createFakeClock(1000)),
  });
  async function press(...keys: KeyPress[]): Promise<void> {
    for (const key of keys) await controller.handleKey(key);
  }
  function frame(): string {
    return renderApp(store.getState(), SIZE, false)
      .join('\n')
      .replaceAll(/[│╭╮╰╯─]/gu, ' ')
      .replaceAll(/\s+/gu, ' ');
  }
  return { fake, store, controller, press, frame };
}

async function openLibrary(harness: ReturnType<typeof setup>): Promise<void> {
  harness.fake.entries = [
    validEntry('alpha', 'Alpha'),
    validEntry('bravo', 'Bravo'),
  ];
  await harness.controller.start();
  await harness.press(named('down'), named('return'));
}

describe('src/tui/application/tui-controller.ts certificate failure on replay', () => {
  it.each(REPLAY_FAILURES)(
    'shows "%s" visibly, starts no replay and keeps the library usable',
    async (message) => {
      const harness = setup();
      harness.fake.replayError = new Error(message);
      await openLibrary(harness);
      await harness.press(named('return'));
      expect(harness.store.getState().screen.kind).toBe('library');
      expect(harness.frame()).toContain(message);
      expect(harness.fake.replayed).toEqual([]);
      await harness.press(named('down'));
      const { screen } = harness.store.getState();
      expect(screen.kind === 'library' && screen.cursor.selected).toBe(1);
    },
  );

  it('replays again once the problem is fixed, from the same library', async () => {
    const harness = setup();
    harness.fake.replayError = new Error(REPLAY_FAILURES[0]);
    await openLibrary(harness);
    await harness.press(named('return'));
    harness.fake.replayError = null;
    await harness.press(named('return'));
    expect(harness.store.getState().screen.kind).toBe('replay');
    expect(harness.fake.replayed).toEqual(['alpha']);
  });

  it('shows a failure the script reports on the replay screen', async () => {
    const harness = setup();
    await openLibrary(harness);
    await harness.press(named('return'));
    harness.fake.replay.resolveFinished({
      status: 'failed',
      steps: [],
      errorMessage: 'The certificate "FNMT personal" is expired.',
      warnings: [],
      runDirectory: null,
    });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(harness.frame()).toContain('is expired.');
    await harness.press(named('escape'));
    expect(harness.store.getState().screen.kind).toBe('library');
  });
});

describe('src/tui/application/tui-controller.ts certificate failure on recording', () => {
  it.each(RECORDING_FAILURES)(
    'shows "%s" visibly and keeps the form editable',
    async (message) => {
      const harness = setup();
      harness.fake.startError = new Error(message);
      await harness.controller.start();
      await harness.press(named('return'));
      await new Promise((resolve) => setTimeout(resolve, 0));
      await harness.press(char('D'), char('e'), char('m'), char('o'));
      await harness.press(named('return'));
      expect(harness.store.getState().screen.kind).toBe('new-recording');
      expect(harness.frame()).toContain(message);
      await harness.press(char('x'));
      expect(harness.frame()).not.toContain(message);
      expect(harness.frame()).toContain('Demox');
    },
  );
});
