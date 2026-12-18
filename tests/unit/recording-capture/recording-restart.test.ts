import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import {
  DEBOUNCE_MS,
  START_MS,
  begin,
  createFakeBrowser,
} from '../../support/recording-run-rig.ts';
import type { FakeBrowser, Harness } from '../../support/recording-run-rig.ts';
import { clickPayload, domSignal } from '../../support/session-signals.ts';

const SECURE = 'https://secure.test';
const LOCKED = new Error('The profile is locked');

function click(harness: Harness, atMs: number): void {
  harness.browser.emit(domSignal(atMs, clickPayload()));
}

function lastSave(harness: Harness) {
  const save = harness.saves.at(-1);
  if (save === undefined) throw new Error('Nothing was saved');
  return save;
}

/** Holds the next launch open until `release` hands out its browser. */
function holdNextLaunch(harness: Harness) {
  const browser = createFakeBrowser();
  let release: () => void = () => undefined;
  const launched = new Promise<FakeBrowser>((resolve) => {
    release = () => {
      resolve(browser);
    };
  });
  const launch = vi
    .spyOn(harness.fake.launcher, 'launch')
    .mockReturnValueOnce(launched);
  return { browser, release, launch };
}

async function withFiveEvents(startUrl: string | null = 'https://a.test/') {
  const harness = await begin(startUrl);
  for (let index = 1; index <= 5; index += 1) click(harness, START_MS + index);
  await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
  return harness;
}

describe('src/recording-capture/application/recording-session.ts (restart)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('a successful restart', () => {
    it('publishes warnings from the renewed profile plan', async () => {
      const harness = await begin();
      harness.renewer.setWarnings(['Brave is running again']);

      await harness.live.restart();

      expect(harness.updates).toContainEqual(
        expect.objectContaining({ warnings: ['Brave is running again'] }),
      );
    });

    it('keeps the identity and hands the new target to the same launch', async () => {
      const harness = await withFiveEvents();
      const first = harness.launches[0];
      await harness.live.restart();
      expect(harness.launches).toHaveLength(2);
      expect(harness.launches[1]).toEqual({
        ...first,
        target: harness.renewer.targets[0],
      });
      expect(harness.renewer.targets[0]?.userDataDir).not.toBe(
        first.target.userDataDir,
      );
      const recording = await harness.live.stop();
      expect(recording).toMatchObject({
        name: 'Checkout flow',
        slug: 'checkout-flow',
        startUrl: 'https://a.test/',
        browser: BRAVE_CHOICE,
        createdAt: '2026-03-04T05:06:07.000Z',
      });
    });

    it('runs the effects in order: close, empty draft, renew, launch', async () => {
      const harness = await withFiveEvents();
      const log: string[] = [];
      const renew = harness.renewer.renew.bind(harness.renewer);
      vi.spyOn(harness.renewer, 'renew').mockImplementation(() => {
        log.push(
          `renew closed=${String(harness.browser.close.mock.calls.length)} emptyDraft=${String(lastSave(harness).events.length === 0)}`,
        );
        return renew();
      });
      const launch = harness.fake.launcher.launch.bind(harness.fake.launcher);
      vi.spyOn(harness.fake.launcher, 'launch').mockImplementation(
        (options) => {
          log.push('launch');
          return launch(options);
        },
      );
      await harness.live.restart();
      expect(log).toEqual(['renew closed=1 emptyDraft=true', 'launch']);
    });

    it('renews and launches only once the old browser has closed', async () => {
      const harness = await withFiveEvents();
      let finishClose: () => void = () => undefined;
      harness.browser.close.mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishClose = resolve;
        }),
      );
      const restarting = harness.live.restart();
      await vi.advanceTimersByTimeAsync(0);
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
      expect(harness.renewer.renewCount()).toBe(0);
      expect(harness.launches).toHaveLength(1);
      finishClose();
      await restarting;
      expect(harness.renewer.renewCount()).toBe(1);
      expect(harness.launches).toHaveLength(2);
    });

    it('writes an empty draft before any new event', async () => {
      const harness = await withFiveEvents();
      await harness.live.restart();
      expect(lastSave(harness)).toMatchObject({
        status: 'recording',
        events: [],
        durationMs: 0,
      });
      expect('certificateRequests' in lastSave(harness)).toBe(false);
    });

    it('resets the events, the pending dialog and the certificate requests', async () => {
      const harness = await withFiveEvents();
      harness.browser.emit({ kind: 'certificate-requested', origin: SECURE });
      harness.browser.emit({
        kind: 'dialog-opened',
        receivedAt: START_MS + 9,
        pageId: 'page1',
        dialogType: 'alert',
        message: 'Hi',
        ordinal: 1,
        defaultValue: '',
      });
      await harness.live.restart();
      expect(harness.updates.at(-1)).toMatchObject({
        events: [],
        pendingDialog: null,
        isPaused: false,
        hasCrashedPage: false,
      });
      expect('certificateRequests' in lastSave(harness)).toBe(false);
    });

    it('collects and saves the same certificate origin again', async () => {
      const harness = await begin();
      harness.browser.emit({ kind: 'certificate-requested', origin: SECURE });
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      await harness.live.restart();
      const second = harness.fake.browsers.at(1);
      second?.emit({ kind: 'certificate-requested', origin: SECURE });
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(lastSave(harness).certificateRequests).toEqual([SECURE]);
    });

    it('restarts the clock when the new browser is launched', async () => {
      const harness = await withFiveEvents();
      harness.clock.advance(20_000);
      await harness.live.restart();
      harness.clock.advance(2000);
      harness.fake.browsers[1]?.emit(
        domSignal(harness.clock.now(), clickPayload()),
      );
      expect(harness.updates.at(-1)?.events).toMatchObject([
        { kind: 'click', offsetMs: 2000 },
      ]);
      const recording = await harness.live.stop();
      expect(recording.durationMs).toBe(2000);
    });

    it('ends unpaused when restarted while paused', async () => {
      const harness = await withFiveEvents();
      harness.live.pause();
      await harness.live.restart();
      expect(harness.updates.at(-1)?.isPaused).toBe(false);
      harness.fake.browsers[1]?.emit(
        domSignal(harness.clock.now(), clickPayload()),
      );
      expect(harness.updates.at(-1)?.events).toHaveLength(1);
    });

    it('opens a blank page again when there is no start URL', async () => {
      const harness = await withFiveEvents(null);
      await harness.live.restart();
      expect(harness.launches[1]?.startUrl).toBeNull();
    });

    it('hands the same certificate to the new browser', async () => {
      const handoff = {
        label: 'Work',
        pfxBase64: 'UEZY',
        passphrase: 'pw',
        origins: [SECURE],
        extraCaCertificates: [],
      };
      const harness = await begin('https://a.test/', undefined, handoff);
      await harness.live.restart();
      expect(harness.launches[1]?.clientCertificate).toBe(handoff);
      expect(harness.renewer.renewCount()).toBe(1);
    });

    it('clears the crash notice', async () => {
      const harness = await withFiveEvents();
      harness.browser.emit({ kind: 'page-crashed', pageId: 'page1' });
      await harness.live.restart();
      expect(harness.updates.at(-1)?.hasCrashedPage).toBe(false);
    });

    it('publishes the reset before an empty-draft save can fail', async () => {
      const harness = await withFiveEvents();
      harness.browser.emit({ kind: 'page-crashed', pageId: 'page1' });
      harness.failures.didFailNext = true;

      await expect(harness.live.restart()).rejects.toThrow(
        'The empty restart snapshot could not be saved: disk full',
      );

      expect(harness.updates.at(-1)).toMatchObject({
        events: [],
        hasCrashedPage: false,
        isClosed: false,
      });
      expect(lastSave(harness).events).toHaveLength(5);
      expect(harness.renewer.renewCount()).toBe(0);
    });

    it('ignores everything the old browser says afterwards', async () => {
      const harness = await withFiveEvents();
      await harness.live.restart();
      click(harness, harness.clock.now());
      harness.browser.emit({
        kind: 'browser-closed',
        receivedAt: harness.clock.now(),
        pageId: 'page1',
      });
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(harness.updates.at(-1)).toMatchObject({
        events: [],
        isClosed: false,
      });
    });

    it('records on the new browser and ends when it closes', async () => {
      const harness = await withFiveEvents();
      await harness.live.restart();
      const second = harness.fake.browsers.at(1);
      second?.emit({
        kind: 'browser-closed',
        receivedAt: harness.clock.now(),
        pageId: 'page1',
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
      expect(lastSave(harness).status).toBe('complete');
    });
  });

  describe('concurrency', () => {
    it('waits for final plan cleanup before completing stop', async () => {
      const harness = await begin();
      let finishRelease: (() => void) | undefined;
      const pendingRelease = new Promise<void>((resolve) => {
        finishRelease = resolve;
      });
      const release = vi
        .spyOn(harness.renewer, 'release')
        .mockReturnValue(pendingRelease);
      const stopping = harness.live.stop();
      let isStopped = false;
      void stopping.then(() => {
        isStopped = true;
      });
      await vi.advanceTimersByTimeAsync(0);
      const isCleanupPending = release.mock.calls.length === 1 && !isStopped;
      finishRelease?.();
      await stopping;

      expect(isCleanupPending).toBe(true);
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
    });

    it('does nothing after the recording ended', async () => {
      const harness = await begin();
      await harness.live.stop();
      await harness.live.restart();
      expect(harness.launches).toHaveLength(1);
      expect(harness.renewer.renewCount()).toBe(0);
    });

    it('reuses a restart that is already running', async () => {
      const harness = await begin();
      await Promise.all([harness.live.restart(), harness.live.restart()]);
      expect(harness.renewer.renewCount()).toBe(1);
      expect(harness.launches).toHaveLength(2);
    });

    it('renews and launches nothing once stop arrives during the empty save', async () => {
      const harness = await begin();
      const restarting = harness.live.restart();
      const recording = await harness.live.stop();
      await restarting;
      expect(recording.status).toBe('complete');
      expect(harness.renewer.renewCount()).toBe(0);
      expect(harness.launches).toHaveLength(1);
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
    });

    it('launches nothing once discard arrives during the renewal', async () => {
      const harness = await begin();
      let finishRenewal: () => void = () => undefined;
      const renewed = harness.renewer.renew();
      const renew = vi.spyOn(harness.renewer, 'renew').mockReturnValueOnce(
        new Promise((resolve) => {
          finishRenewal = () => {
            resolve(renewed);
          };
        }),
      );
      const restarting = harness.live.restart();
      await vi.advanceTimersByTimeAsync(0);
      expect(renew).toHaveBeenCalledTimes(1);
      const discarding = harness.live.discard();
      finishRenewal();
      await discarding;
      await restarting;
      expect(harness.launches).toHaveLength(1);
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
    });

    it('lets stop wait for a launch under way and then closes the new browser', async () => {
      const harness = await begin();
      const launch = holdNextLaunch(harness);
      const restarting = harness.live.restart();
      await vi.advanceTimersByTimeAsync(0);
      expect(launch.launch).toHaveBeenCalledTimes(1);
      const stopping = harness.live.stop();
      launch.release();
      const recording = await stopping;
      await restarting;
      expect(recording.status).toBe('complete');
      expect(launch.browser.close).toHaveBeenCalledTimes(1);
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
    });

    it('lets discard wait for a launch under way and then closes the new browser', async () => {
      const harness = await begin();
      const launch = holdNextLaunch(harness);
      const restarting = harness.live.restart();
      await vi.advanceTimersByTimeAsync(0);
      expect(launch.launch).toHaveBeenCalledTimes(1);
      const discarding = harness.live.discard();
      launch.release();
      await discarding;
      await restarting;
      expect(launch.browser.close).toHaveBeenCalledTimes(1);
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
    });

    it('does not pause or resume while restarting', async () => {
      const harness = await begin();
      const restarting = harness.live.restart();
      harness.live.pause();
      await restarting;
      expect(harness.updates.some((update) => update.isPaused)).toBe(false);
    });
  });

  describe('a failed restart', () => {
    it('rejects, closes the old browser and leaves an empty draft', async () => {
      const harness = await withFiveEvents();
      harness.fake.failNextLaunch(LOCKED);
      await expect(harness.live.restart()).rejects.toBe(LOCKED);
      expect(harness.browser.close).toHaveBeenCalledTimes(1);
      expect(lastSave(harness).events).toEqual([]);
      expect(harness.updates.at(-1)).toMatchObject({
        events: [],
        isPaused: false,
        hasCrashedPage: false,
        isClosed: false,
      });
    });

    it('relaunches nothing until the old browser closes, then retries it', async () => {
      const harness = await withFiveEvents();
      harness.browser.close.mockRejectedValueOnce(new Error('Target crashed'));
      await expect(harness.live.restart()).rejects.toThrow(
        'The previous browser could not be closed: Target crashed',
      );
      const launchesAfterFailure = harness.launches.length;
      await harness.live.restart();
      expect(launchesAfterFailure).toBe(1);
      expect(harness.browser.close).toHaveBeenCalledTimes(2);
      expect(harness.launches).toHaveLength(2);
    });

    it('closes an old browser that failed to close when discarded', async () => {
      const harness = await begin();
      harness.browser.close.mockRejectedValueOnce(new Error('Target crashed'));
      await expect(harness.live.restart()).rejects.toThrow();
      await harness.live.discard();
      expect(harness.browser.close).toHaveBeenCalledTimes(2);
      expect(harness.launches).toHaveLength(1);
    });

    it('makes no automatic retry', async () => {
      const harness = await begin();
      harness.fake.failNextLaunch(LOCKED);
      await expect(harness.live.restart()).rejects.toBe(LOCKED);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(harness.launches).toHaveLength(2);
    });

    it('also fails when the renewer cannot plan a new launch', async () => {
      const harness = await begin();
      harness.renewer.failNextRenew(LOCKED);
      await expect(harness.live.restart()).rejects.toBe(LOCKED);
      expect(harness.launches).toHaveLength(1);
    });

    it('clears the failure and records again when a retry succeeds', async () => {
      const harness = await begin();
      harness.fake.failNextLaunch(LOCKED);
      await expect(harness.live.restart()).rejects.toBe(LOCKED);
      await harness.live.restart();
      harness.fake.browsers[1]?.emit(
        domSignal(harness.clock.now(), clickPayload()),
      );
      expect(harness.updates.at(-1)?.events).toHaveLength(1);
    });

    it('makes exactly one attempt per call when a retry fails again', async () => {
      const harness = await begin();
      const second = new Error('Browser not found');
      harness.fake.failNextLaunch(LOCKED);
      await expect(harness.live.restart()).rejects.toBe(LOCKED);
      harness.fake.failNextLaunch(second);
      await expect(harness.live.restart()).rejects.toBe(second);
      expect(harness.launches).toHaveLength(3);
    });

    it('attempts the sixth restart after five failures like the first', async () => {
      const harness = await begin();
      for (let failure = 0; failure < 5; failure += 1) {
        harness.fake.failNextLaunch(LOCKED);
        await expect(harness.live.restart()).rejects.toBe(LOCKED);
      }
      await harness.live.restart();
      expect(harness.launches).toHaveLength(7);
      expect(harness.fake.browsers).toHaveLength(2);
    });

    it('does not pause while there is no browser', async () => {
      const harness = await begin();
      harness.fake.failNextLaunch(LOCKED);
      await expect(harness.live.restart()).rejects.toBe(LOCKED);
      const count = harness.updates.length;
      harness.live.pause();
      expect(harness.updates).toHaveLength(count);
    });

    it('lets discard end the run without relaunching', async () => {
      const harness = await begin();
      harness.fake.failNextLaunch(LOCKED);
      await expect(harness.live.restart()).rejects.toBe(LOCKED);
      await harness.live.discard();
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
      expect(harness.launches).toHaveLength(2);
    });

    it('keeps the retained events and their duration when the old browser did not close', async () => {
      const harness = await withFiveEvents();
      harness.clock.advance(10_000);
      const keptDurationMs = harness.clock.now() - START_MS;
      harness.browser.close.mockRejectedValueOnce(new Error('Target crashed'));
      await expect(harness.live.restart()).rejects.toThrow();
      harness.clock.advance(30_000);
      const recording = await harness.live.stop();
      expect(recording.events).toHaveLength(5);
      expect(recording.durationMs).toBe(keptDurationMs);
    });

    it('publishes the retained events when the old browser did not close', async () => {
      const harness = await withFiveEvents();
      harness.browser.close.mockRejectedValueOnce(new Error('Target crashed'));
      const updatesBefore = harness.updates.length;
      await expect(harness.live.restart()).rejects.toThrow();
      expect(harness.updates).toHaveLength(updatesBefore + 1);
      expect(harness.updates.at(-1)?.events).toHaveLength(5);
    });

    it('lets stop save the empty snapshot and end', async () => {
      const harness = await withFiveEvents();
      harness.fake.failNextLaunch(LOCKED);
      await expect(harness.live.restart()).rejects.toBe(LOCKED);
      harness.clock.advance(30_000);
      const recording = await harness.live.stop();
      expect(recording).toMatchObject({
        status: 'complete',
        events: [],
        durationMs: 0,
      });
      expect(lastSave(harness).status).toBe('complete');
    });
  });
});
