import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SessionSignal } from '../../../src/recording-capture/application/ports/browser-launcher.ts';
import type { RecordingUpdate } from '../../../src/recording-capture/application/recording-session.ts';
import { startRecording } from '../../../src/recording-capture/application/recording-session.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { ProfileLockedAtLaunchError } from '../../../src/recording-capture/domain/is-profile-in-use-error.ts';
import { BRAVE_CHOICE, BRAVE_TARGET } from '../../support/browser-fixtures.ts';
import { createFakeClock } from '../../support/fake-clock.ts';
import {
  DEBOUNCE_MS,
  START_MS,
  begin,
  createFakeBrowser,
  createFakeRenewer,
} from '../../support/recording-run-rig.ts';
import type { Harness } from '../../support/recording-run-rig.ts';
import {
  clickPayload,
  domSignal,
  inputPayload,
  navigationSignal,
  pageClosedSignal,
  pageOpenedSignal,
} from '../../support/session-signals.ts';

function click(harness: Harness, afterMs: number): void {
  harness.browser.emit(domSignal(START_MS + afterMs, clickPayload()));
}

describe('src/recording-capture/application/recording-session.ts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('starting', () => {
    it('launches a headed browser at the start URL in a 1280x800 window', async () => {
      const harness = await begin('https://a.test/');
      expect(harness.launches).toEqual([
        {
          startUrl: 'https://a.test/',
          display: { kind: 'window', width: 1280, height: 800 },
          isHeadless: false,
          target: BRAVE_TARGET,
        },
      ]);
    });

    it('hands the prepared target over untouched', async () => {
      const harness = await begin();
      expect(harness.launches[0]?.target).toBe(BRAVE_TARGET);
    });

    it('launches headless when the composition asks for it', async () => {
      const harness = await begin(null, true);
      expect(harness.launches[0]?.isHeadless).toBe(true);
    });

    it('offers the client certificate to the launcher when one is prepared', async () => {
      const handoff = {
        label: 'Work',
        pfxBase64: 'UEZY',
        passphrase: 'pw',
        origins: ['https://a.test'],
        extraCaCertificates: [],
      };
      const harness = await begin('https://a.test/', undefined, handoff);
      expect(harness.launches[0]?.clientCertificate).toBe(handoff);
    });

    it('launches with no client certificate key when none is prepared', async () => {
      const harness = await begin('https://a.test/');
      expect('clientCertificate' in (harness.launches[0] ?? {})).toBe(false);
    });

    it('launches with no start URL when there is none', async () => {
      const harness = await begin();
      expect(harness.launches[0]?.startUrl).toBeNull();
    });
  });

  describe('starting on a locked profile', () => {
    const lockError = new ProfileLockedAtLaunchError(new Error('locked'));

    async function startLocked(saves: Recording[]): Promise<unknown> {
      return startRecording(
        {
          launcher: { launch: () => Promise.reject(lockError) },
          clock: createFakeClock(START_MS),
          renewer: createFakeRenewer(),
          sink: {
            save: (recording) => {
              saves.push(recording);
              return Promise.resolve();
            },
          },
          now: () => new Date('2026-03-04T05:06:07.000Z'),
        },
        {
          name: 'Locked',
          slug: 'locked',
          startUrl: null,
          browser: BRAVE_CHOICE,
          target: BRAVE_TARGET,
        },
      ).catch((error: unknown) => error);
    }

    it('creates no recording and reports the lock error itself', async () => {
      const saves: Recording[] = [];
      await expect(startLocked(saves)).resolves.toBe(lockError);
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
      expect(saves).toEqual([]);
    });
  });

  describe('what a saved recording says about its browser', () => {
    const chromeCopy = {
      browserId: 'chrome',
      profileMode: 'copy-of-real',
      sourceProfile: 'Profile 2',
    } as const;

    async function savedWith(choice: typeof chromeCopy | typeof BRAVE_CHOICE) {
      const saves: Recording[] = [];
      const live = await startRecording(
        {
          launcher: { launch: () => Promise.resolve(createFakeBrowser()) },
          clock: createFakeClock(START_MS),
          renewer: createFakeRenewer(),
          sink: {
            save: (recording) => {
              saves.push(recording);
              return Promise.resolve();
            },
          },
          now: () => new Date('2026-03-04T05:06:07.000Z'),
        },
        {
          name: 'Saved',
          slug: 'saved',
          startUrl: null,
          browser: choice,
          target: {
            ...BRAVE_TARGET,
            userDataDir: '/secret/profile/copy',
            browserArgs: ['--profile-directory=Profile 2'],
          },
        },
      );
      return live.stop();
    }

    it('holds the browser and the profile mode of the choice', async () => {
      const recording = await savedWith(chromeCopy);
      expect(recording.browser).toEqual(chromeCopy);
    });

    it('keeps every other choice as chosen too', async () => {
      const recording = await savedWith(BRAVE_CHOICE);
      expect(recording.browser).toEqual(BRAVE_CHOICE);
    });

    it('never stores a path, an argument or any profile content', async () => {
      const text = JSON.stringify(await savedWith(chromeCopy));
      expect(text).not.toContain('/secret/profile/copy');
      expect(text).not.toContain('--profile-directory');
      expect(text).not.toContain('Brave Browser');
    });
  });

  describe('events', () => {
    it('publishes the timeline with offsets from the session start', async () => {
      const harness = await begin();
      click(harness, 120);
      harness.browser.emit(domSignal(START_MS + 300, inputPayload('hey')));
      const last = harness.updates.at(-1);
      expect(last?.events).toMatchObject([
        { kind: 'click', offsetMs: 120 },
        { kind: 'fill', value: 'hey', offsetMs: 300 },
      ]);
      expect(last).toMatchObject({ pendingDialog: null, isClosed: false });
    });

    it('stops publishing to a listener that unsubscribed', async () => {
      const harness = await begin();
      const received: RecordingUpdate[] = [];
      const unsubscribe = harness.live.subscribe((update) =>
        received.push(update),
      );
      click(harness, 10);
      unsubscribe();
      click(harness, 900);
      expect(received).toHaveLength(1);
    });
  });

  describe('resuming pending navigation reports', () => {
    it('reconciles delayed pause-time navigations before capture resumes', async () => {
      const harness = await begin();
      harness.browser.emit(
        navigationSignal(START_MS + 10, 'https://a.test/start'),
      );
      harness.clock.advance(1000);
      harness.live.pause();
      let finishHistoryReads: () => void = () => {};
      harness.browser.flushPendingSignals.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            finishHistoryReads = () => {
              harness.browser.emit(
                navigationSignal(START_MS + 1200, 'https://a.test/next'),
              );
              harness.browser.emit(
                navigationSignal(START_MS + 1300, 'https://a.test/final'),
              );
              resolve();
            };
          }),
      );

      const resuming = harness.live.resume();
      await Promise.resolve();
      expect(harness.updates.at(-1)?.isPaused).toBe(true);
      // The reports arrive inside a pause that has already lasted 400 ms.
      harness.clock.advance(400);
      finishHistoryReads();
      await resuming;

      expect(harness.updates.at(-1)?.events).toMatchObject([
        { kind: 'goto', url: 'https://a.test/start' },
        { kind: 'goto', url: 'https://a.test/final', offsetMs: 1000 },
      ]);
      expect(harness.updates.at(-1)?.events).not.toContainEqual(
        expect.objectContaining({ url: 'https://a.test/next' }),
      );
    });

    it('does not let an old resume block the restarted capture', async () => {
      const harness = await begin();
      harness.live.pause();
      let finishOldFlush: () => void = () => undefined;
      harness.browser.flushPendingSignals.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            finishOldFlush = resolve;
          }),
      );
      const oldResume = harness.live.resume();
      await Promise.resolve();

      await harness.live.restart();
      harness.live.pause();
      const replacement = harness.fake.browsers[1];

      let finishNewFlush: () => void = () => undefined;
      replacement.flushPendingSignals.mockImplementation(
        () =>
          new Promise<void>((resolve) => {
            finishNewFlush = resolve;
          }),
      );
      const newResume = harness.live.resume();
      await Promise.resolve();
      const didFlushReplacement =
        replacement.flushPendingSignals.mock.calls.length === 1;

      finishOldFlush();
      await oldResume;
      const isPausedAfterOldFlush = harness.updates.at(-1)?.isPaused;
      finishNewFlush();
      await newResume;

      expect(didFlushReplacement).toBe(true);
      expect(isPausedAfterOldFlush).toBe(true);
      expect(harness.updates.at(-1)?.isPaused).toBe(false);
    });
  });

  describe('debounced saving', () => {
    it('saves once, 250 ms after the last event, with every event so far', async () => {
      const harness = await begin();
      click(harness, 10);
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
      click(harness, 200);
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
      expect(harness.saves).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1);
      expect(harness.saves).toHaveLength(1);
      expect(harness.saves[0]).toMatchObject({
        status: 'recording',
        events: [{ offsetMs: 10 }, { offsetMs: 200 }],
      });
    });

    it('does not save when nothing was recorded', async () => {
      const harness = await begin();
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 4);
      expect(harness.saves).toEqual([]);
    });

    it('keeps the previous save when a write fails, and saves again later', async () => {
      const harness = await begin();
      click(harness, 10);
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      harness.failures.didFailNext = true;
      click(harness, 400);
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(harness.saves).toHaveLength(1);
      expect(harness.saves[0]?.events).toHaveLength(1);
      click(harness, 800);
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(harness.saves.at(-1)?.events).toHaveLength(3);
    });
  });

  describe('stop', () => {
    it('saves the complete recording and closes the browser', async () => {
      const harness = await begin('https://a.test/');
      for (const afterMs of [10, 20, 30, 40, 50]) click(harness, afterMs * 100);
      harness.clock.advance(7000);
      const recording = await harness.live.stop();
      expect(recording).toMatchObject({
        schemaVersion: 2,
        name: 'Checkout flow',
        slug: 'checkout-flow',
        startUrl: 'https://a.test/',
        status: 'complete',
        durationMs: 7000,
        display: { kind: 'window', width: 1280, height: 800 },
        browser: BRAVE_CHOICE,
        createdAt: '2026-03-04T05:06:07.000Z',
        updatedAt: '2026-03-04T05:06:07.000Z',
      });
      expect(recording.events).toHaveLength(5);
      expect(harness.saves.at(-1)).toEqual(recording);
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
    });

    it('lasts at least until the last event', async () => {
      const harness = await begin();
      click(harness, 9000);
      const recording = await harness.live.stop();
      expect(recording.durationMs).toBe(9000);
    });

    it('cancels the pending debounced save instead of saving twice', async () => {
      const harness = await begin();
      click(harness, 10);
      await harness.live.stop();
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
      expect(harness.saves).toHaveLength(1);
      expect(harness.saves[0]?.status).toBe('complete');
    });

    it('answers a second stop with the same recording and saves once', async () => {
      const harness = await begin();
      click(harness, 10);
      const first = await harness.live.stop();
      const second = await harness.live.stop();
      expect(second).toBe(first);
      expect(harness.saves).toHaveLength(1);
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
    });

    it('ignores signals that arrive after it', async () => {
      const harness = await begin();
      const recording = await harness.live.stop();
      click(harness, 10);
      expect(recording.events).toEqual([]);
      expect(harness.updates.at(-1)?.events).toEqual([]);
    });

    it('closes the browser and rejects when the final save fails', async () => {
      const harness = await begin();
      click(harness, 10);
      harness.failures.didFailNext = true;
      await expect(harness.live.stop()).rejects.toThrow('disk full');
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
    });
  });

  describe('the browser going away', () => {
    it('saves, closes and ends the session when the browser closes', async () => {
      const harness = await begin();
      click(harness, 10);
      harness.browser.emit({
        kind: 'browser-closed',
        receivedAt: START_MS + 20,
        pageId: 'page1',
      });
      const recording = await harness.live.stop();
      expect(recording.status).toBe('complete');
      expect(recording.events).toHaveLength(1);
      expect(harness.saves).toHaveLength(1);
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
    });

    it('ends the session when the last page closes', async () => {
      const harness = await begin();
      harness.browser.emit(pageOpenedSignal(START_MS + 10, 'page2'));
      harness.browser.emit(pageClosedSignal(START_MS + 20, 'page2'));
      expect(harness.updates.at(-1)?.isClosed).toBe(false);
      harness.browser.emit(pageClosedSignal(START_MS + 30, 'page1'));
      const recording = await harness.live.stop();
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
      expect(recording.events.map((event) => event.kind)).toEqual([
        'page-opened',
        'page-closed',
      ]);
    });
  });

  describe('client certificate requests', () => {
    const requested = (origin: string): SessionSignal => ({
      kind: 'certificate-requested',
      origin,
    });

    it('adds no event and moves no offset', async () => {
      const plain = await begin();
      const noisy = await begin();
      for (const harness of [plain, noisy]) click(harness, 10);
      noisy.browser.emit(requested('https://secure.test'));
      for (const harness of [plain, noisy]) {
        click(harness, 30);
        click(harness, 70);
      }
      const [withoutRequest, withRequest] = await Promise.all([
        plain.live.stop(),
        noisy.live.stop(),
      ]);
      expect(withRequest.events).toHaveLength(3);
      expect(withRequest.events).toEqual(withoutRequest.events);
    });

    it('saves the origins in first-seen order without repeats', async () => {
      const harness = await begin();
      for (const origin of [
        'https://secure.test',
        'https://secure.test',
        'https://other.test',
        'https://secure.test',
      ]) {
        harness.browser.emit(requested(origin));
      }
      const recording = await harness.live.stop();
      expect(recording.certificateRequests).toEqual([
        'https://secure.test',
        'https://other.test',
      ]);
      expect(harness.saves.at(-1)?.certificateRequests).toEqual([
        'https://secure.test',
        'https://other.test',
      ]);
    });

    it('writes no key at all when no site asked, like before the feature', async () => {
      const harness = await begin();
      click(harness, 10);
      const recording = await harness.live.stop();
      expect('certificateRequests' in recording).toBe(false);
      expect('certificateRequests' in (harness.saves.at(-1) ?? {})).toBe(false);
    });

    it('does not collect an origin the launch certificate covers', async () => {
      const handoff = {
        label: 'Work',
        pfxBase64: 'UEZY',
        passphrase: 'pw',
        origins: ['https://a.test', 'https://b.test'],
        extraCaCertificates: [],
      };
      const harness = await begin('https://a.test/', undefined, handoff);
      harness.browser.emit(requested('https://a.test'));
      harness.browser.emit(requested('https://c.test'));
      harness.browser.emit(requested('https://b.test'));
      const recording = await harness.live.stop();
      expect(recording.certificateRequests).toEqual(['https://c.test']);
    });

    it('collects covered-looking origins when no certificate was handed over', async () => {
      const harness = await begin('https://a.test/');
      harness.browser.emit(requested('https://a.test'));
      const recording = await harness.live.stop();
      expect(recording.certificateRequests).toEqual(['https://a.test']);
    });

    it('keeps up to 64 distinct origins so covered ones can be dropped later', async () => {
      const harness = await begin();
      for (let index = 0; index < 70; index += 1) {
        harness.browser.emit(requested(`https://site${String(index)}.test`));
      }
      const recording = await harness.live.stop();
      expect(recording.certificateRequests).toHaveLength(64);
      expect(recording.certificateRequests?.[63]).toBe('https://site63.test');
    });

    it('saves a new origin on its own after the debounce, and a repeat adds no save', async () => {
      const harness = await begin();
      harness.browser.emit(requested('https://secure.test'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(harness.saves).toHaveLength(1);
      expect(harness.saves[0]).toMatchObject({
        status: 'recording',
        certificateRequests: ['https://secure.test'],
      });
      harness.browser.emit(requested('https://secure.test'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
      expect(harness.saves).toHaveLength(1);
    });

    it('keeps the origin when the user closes the browser', async () => {
      const harness = await begin();
      harness.browser.emit(requested('https://secure.test'));
      harness.browser.emit({
        kind: 'browser-closed',
        receivedAt: START_MS + 20,
        pageId: 'page1',
      });
      await harness.live.stop();
      expect(harness.saves.at(-1)).toMatchObject({
        status: 'complete',
        certificateRequests: ['https://secure.test'],
      });
    });
  });

  describe('dialogs', () => {
    const opened: SessionSignal = {
      kind: 'dialog-opened',
      receivedAt: START_MS + 100,
      pageId: 'page1',
      dialogType: 'prompt',
      message: 'Name?',
      ordinal: 1,
      defaultValue: '',
    };

    it('holds the dialog as pending until it is answered', async () => {
      const harness = await begin();
      harness.browser.emit(opened);
      expect(harness.updates.at(-1)?.pendingDialog).toEqual(opened);
    });

    it('answers the browser and records the dialog event', async () => {
      const harness = await begin();
      click(harness, 50);
      harness.browser.emit(opened);
      harness.clock.advance(900);
      await harness.live.respondToDialog({
        action: 'accept',
        promptText: 'abc',
      });
      expect(harness.browser.respond).toHaveBeenCalledWith({
        action: 'accept',
        promptText: 'abc',
      });
      const last = harness.updates.at(-1);
      expect(last?.pendingDialog).toBeNull();
      expect(last?.events[1]).toMatchObject({
        kind: 'dialog',
        dialogType: 'prompt',
        message: 'Name?',
        defaultValue: '',
        ordinal: 1,
        action: 'accept',
        promptText: 'abc',
        offsetMs: 900,
      });
    });

    it('keeps the dialog pending when the browser refuses the answer', async () => {
      const harness = await begin();
      harness.browser.emit(opened);
      harness.browser.respond.mockRejectedValueOnce(new Error('page closed'));
      await expect(
        harness.live.respondToDialog({ action: 'dismiss', promptText: null }),
      ).rejects.toThrow('page closed');
      expect(harness.updates.at(-1)?.pendingDialog).toEqual(opened);
    });

    describe('answered in the browser itself', () => {
      const closed: SessionSignal = {
        kind: 'dialog-closed',
        receivedAt: START_MS + 400,
        pageId: 'page1',
        dialogType: 'prompt',
        message: 'Name?',
        defaultValue: '',
        ordinal: 1,
        action: 'accept',
        promptText: 'native',
      };

      it('records the answer the browser reported and clears the pending dialog', async () => {
        const harness = await begin();
        harness.browser.emit(opened);
        harness.browser.emit(closed);
        const last = harness.updates.at(-1);
        expect(last?.pendingDialog).toBeNull();
        expect(last?.events).toEqual([
          {
            kind: 'dialog',
            offsetMs: 400,
            pageId: 'page1',
            dialogType: 'prompt',
            message: 'Name?',
            defaultValue: '',
            ordinal: 1,
            action: 'accept',
            promptText: 'native',
          },
        ]);
      });

      it('drops typed text for a dismissed prompt', async () => {
        const harness = await begin();
        harness.browser.emit(opened);
        harness.browser.emit({
          ...closed,
          action: 'dismiss',
          promptText: 'ignored',
        });
        expect(harness.updates.at(-1)?.events[0]).toMatchObject({
          action: 'dismiss',
          promptText: null,
        });
      });

      it('saves the dialog event like any other', async () => {
        const harness = await begin();
        harness.browser.emit(opened);
        harness.browser.emit(closed);
        await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
        expect(harness.saves.at(-1)?.events).toHaveLength(1);
      });
    });

    it('forwards an answer when no dialog is pending without recording one', async () => {
      const harness = await begin();
      await harness.live.respondToDialog({
        action: 'accept',
        promptText: null,
      });
      expect(harness.browser.respond).toHaveBeenCalledTimes(1);
      expect(harness.updates).toEqual([]);
    });

    it('ignores a dialog response from the browser replaced during its await', async () => {
      const harness = await begin();
      harness.browser.emit(opened);
      let finishResponse: (() => void) | undefined;
      harness.browser.respond.mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            finishResponse = resolve;
          }),
      );
      const response = harness.live.respondToDialog({
        action: 'accept',
        promptText: 'old answer',
      });
      await harness.live.restart();
      const replacementDialog = {
        ...opened,
        receivedAt: START_MS + 200,
        message: 'New browser?',
      };
      harness.fake.browsers[1]?.emit(replacementDialog);
      finishResponse?.();
      await response;

      expect(harness.updates.at(-1)).toMatchObject({
        events: [],
        pendingDialog: replacementDialog,
      });
    });
  });

  describe('discard', () => {
    it('closes the browser and never saves the discarded recording', async () => {
      const harness = await begin();
      click(harness, 10);
      await harness.live.discard();
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
      expect(harness.saves).toEqual([]);
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
    });

    it('cannot be stopped afterwards', async () => {
      const harness = await begin();
      await harness.live.discard();
      await expect(harness.live.stop()).rejects.toThrow('discarded');
    });

    it('does nothing once the recording was stopped', async () => {
      const harness = await begin();
      await harness.live.stop();
      await harness.live.discard();
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
    });
  });
});
