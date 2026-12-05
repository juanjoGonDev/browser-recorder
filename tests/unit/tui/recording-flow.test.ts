import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { LibraryScreen } from '../../../src/tui/domain/app-state.ts';
import type { RecordingUpdateView } from '../../../src/tui/domain/app-views.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import { recordingUpdateView } from '../../support/tui-fixtures.ts';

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
  return { fake, store, controller, press };
}

type Harness = ReturnType<typeof setup>;

async function startRecording(harness: Harness): Promise<void> {
  await harness.controller.start();
  await harness.press(named('return'));
  for (const letter of 'Demo') await harness.press(char(letter));
  await harness.press(named('return'));
}

/** Lets the flow's pending library load and notice finish. */
const settle = (): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

const closing = (
  certificateRequests: readonly string[] = [],
): RecordingUpdateView =>
  recordingUpdateView({ isClosed: true, certificateRequests });

function library(harness: Harness): LibraryScreen {
  const { screen } = harness.store.getState();
  if (screen.kind !== 'library') throw new Error(`on ${screen.kind}`);
  return screen;
}

/** The real session publishes its closing update before stop() settles. */
function endsBeforeStopSettles(
  harness: Harness,
  outcome: 'save' | 'fail',
  certificateRequests: readonly string[] = [],
): void {
  const { live } = harness.fake;
  live.stop = () => {
    live.stopCount += 1;
    live.emit(closing(certificateRequests));
    return outcome === 'fail'
      ? Promise.reject(new Error('disk full'))
      : Promise.resolve({ certificateRequests });
  };
}

describe('src/tui/application/recording-flow.ts', () => {
  describe('the certificate request notice', () => {
    const noticeTail =
      'asked for a client certificate. Import one under Certificates, then assign it with c in the Library.';

    it('names the saved origins after the user stops', async () => {
      const harness = setup();
      await startRecording(harness);
      harness.fake.live.savedCertificateRequests = ['https://secure.test'];
      await harness.press(char('s'));
      expect(library(harness).certificateNotice).toBe(
        `https://secure.test ${noticeTail}`,
      );
      expect(library(harness).error).toBeNull();
    });

    it('lists several origins in order when the closing update arrives first', async () => {
      const harness = setup();
      await startRecording(harness);
      endsBeforeStopSettles(harness, 'save', [
        'https://a.test',
        'https://b.test',
      ]);
      await harness.press(char('s'));
      expect(library(harness).certificateNotice).toBe(
        `https://a.test and https://b.test ${noticeTail}`,
      );
    });

    it('shows it when the user closes the browser', async () => {
      const harness = setup();
      await startRecording(harness);
      harness.fake.live.emit(closing(['https://secure.test']));
      await settle();
      expect(library(harness).certificateNotice).toBe(
        `https://secure.test ${noticeTail}`,
      );
      expect(harness.fake.live.stopCount).toBe(0);
    });

    it('shows nothing when no origin was saved, as before', async () => {
      const harness = setup();
      await startRecording(harness);
      await harness.press(char('s'));
      expect(library(harness).certificateNotice).toBeNull();
      expect(library(harness).error).toBeNull();
    });

    it('shows nothing when the browser closes with no origin saved', async () => {
      const harness = setup();
      await startRecording(harness);
      harness.fake.live.emit(closing());
      await settle();
      expect(library(harness).certificateNotice).toBeNull();
    });

    it('shows the failure and no notice when the save fails', async () => {
      const harness = setup();
      await startRecording(harness);
      endsBeforeStopSettles(harness, 'fail', ['https://secure.test']);
      await harness.press(char('s'));
      expect(library(harness).error).toBe('disk full');
      expect(library(harness).certificateNotice).toBeNull();
    });
  });

  describe('a failed save when the recording ends', () => {
    it('is shown in the library even though the closing update arrives first', async () => {
      const harness = setup();
      await startRecording(harness);
      endsBeforeStopSettles(harness, 'fail');
      await harness.press(char('s'));
      expect(library(harness).error).toBe('disk full');
      expect(library(harness).certificateNotice).toBeNull();
    });

    it('is shown when the failed save carried no requests either', async () => {
      const harness = setup();
      await startRecording(harness);
      harness.fake.live.stopError = new Error('read-only folder');
      await harness.press(char('s'));
      expect(library(harness).error).toBe('read-only folder');
    });

    it('stays out of the way of a browser the user closed', async () => {
      const harness = setup();
      await startRecording(harness);
      harness.fake.live.emit(closing());
      await settle();
      expect(library(harness).error).toBeNull();
      expect(harness.fake.live.stopCount).toBe(0);
    });
  });

  describe('discarding', () => {
    it('shows no error and no notice when the closing update arrives first', async () => {
      const harness = setup();
      await startRecording(harness);
      const { live } = harness.fake;
      live.discard = () => {
        live.discardCount += 1;
        live.emit(closing(['https://secure.test']));
        return Promise.resolve();
      };
      await harness.press(char('x'), char('y'));
      expect(live.discardCount).toBe(1);
      expect(library(harness).error).toBeNull();
      expect(library(harness).certificateNotice).toBeNull();
    });

    it('leaves the library once, with the failure when the discard fails', async () => {
      const harness = setup();
      await startRecording(harness);
      const { live } = harness.fake;
      live.discard = () => {
        live.emit(closing());
        return Promise.reject(new Error('cannot delete'));
      };
      await harness.press(char('x'), char('y'));
      expect(library(harness).error).toBe('cannot delete');
    });
  });
});
