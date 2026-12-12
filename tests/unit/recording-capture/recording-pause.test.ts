import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEBOUNCE_MS,
  START_MS,
  begin,
} from '../../support/recording-run-rig.ts';
import type { Harness } from '../../support/recording-run-rig.ts';
import {
  clickPayload,
  domSignal,
  navigationSignal,
  pageClosedSignal,
  pageOpenedSignal,
} from '../../support/session-signals.ts';

const SECURE = 'https://secure.test';

function click(harness: Harness, afterMs: number): void {
  harness.browser.emit(domSignal(START_MS + afterMs, clickPayload()));
}

function kinds(harness: Harness): string[] {
  return (harness.updates.at(-1)?.events ?? []).map((event) => event.kind);
}

async function pausedAt(afterMs: number): Promise<Harness> {
  const harness = await begin();
  harness.clock.advance(afterMs);
  harness.live.pause();
  return harness;
}

describe('src/recording-capture/application/recording-session.ts (pause)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('the gate', () => {
    it('stores no event and writes no draft while paused', async () => {
      const harness = await pausedAt(1000);
      click(harness, 1200);
      harness.browser.emit(
        navigationSignal(START_MS + 1300, 'https://a.test/'),
      );
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 4);
      expect(kinds(harness)).toEqual([]);
      expect(harness.saves).toEqual([]);
    });

    it('reports the pause state to listeners and flips it back on resume', async () => {
      const harness = await begin();
      harness.live.pause();
      expect(harness.updates.at(-1)?.isPaused).toBe(true);
      await harness.live.resume();
      expect(harness.updates.at(-1)?.isPaused).toBe(false);
    });

    it('records again after the resume', async () => {
      const harness = await pausedAt(1000);
      harness.clock.advance(30_000);
      await harness.live.resume();
      click(harness, 31_500);
      expect(harness.updates.at(-1)?.events).toMatchObject([
        { kind: 'click', offsetMs: 1500 },
      ]);
    });

    it('publishes and saves a pre-pause event delivered while paused', async () => {
      const harness = await begin();
      harness.clock.advance(1000);
      harness.live.pause();
      harness.browser.emit(domSignal(START_MS + 900, clickPayload()));

      expect(harness.updates.at(-1)?.events).toMatchObject([
        { kind: 'click', offsetMs: 900 },
      ]);
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(harness.saves.at(-1)?.events).toMatchObject([
        { kind: 'click', offsetMs: 900 },
      ]);
    });

    it('does nothing when pausing twice or resuming without a pause', async () => {
      const harness = await begin();
      await harness.live.resume();
      expect(harness.updates).toEqual([]);
      harness.live.pause();
      harness.live.pause();
      expect(harness.updates).toHaveLength(1);
    });

    it('keeps a pause requested right after a resume without a pause', async () => {
      const harness = await begin();
      const resuming = harness.live.resume();
      harness.live.pause();
      await resuming;

      expect(harness.updates.at(-1)?.isPaused).toBe(true);
      expect(harness.browser.flushPendingSignals).not.toHaveBeenCalled();
    });
  });

  describe('resume', () => {
    it('appends the reconciliation events and saves them', async () => {
      const harness = await pausedAt(1000);
      harness.browser.emit(
        navigationSignal(START_MS + 1500, 'https://a.test/final'),
      );
      harness.browser.emit(pageOpenedSignal(START_MS + 1600, 'page2'));
      harness.clock.advance(10_000);
      await harness.live.resume();
      expect(kinds(harness)).toEqual(['goto', 'page-opened']);
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(harness.saves.at(-1)?.events).toMatchObject([
        { kind: 'goto', url: 'https://a.test/final', offsetMs: 1000 },
        { kind: 'page-opened', offsetMs: 1000 },
      ]);
    });

    it('appends nothing when the pages did not change', async () => {
      const harness = await pausedAt(1000);
      await harness.live.resume();
      expect(kinds(harness)).toEqual([]);
    });

    it('keeps the schema and the event fields unchanged', async () => {
      const harness = await pausedAt(1000);
      harness.browser.emit(pageOpenedSignal(START_MS + 1500, 'page2'));
      await harness.live.resume();
      const recording = await harness.live.stop();
      expect(recording.schemaVersion).toBe(2);
      expect(recording.events[0]).toEqual({
        kind: 'page-opened',
        offsetMs: 1000,
        pageId: 'page2',
        openerPageId: 'page1',
        cause: 'user',
        url: 'about:blank',
      });
    });
  });

  describe('ending while paused', () => {
    it('freezes durationMs at the pause start when stopping', async () => {
      const harness = await pausedAt(4000);
      harness.clock.advance(60_000);
      const recording = await harness.live.stop();
      expect(recording.durationMs).toBe(4000);
    });

    it('saves a complete recording with the frozen duration when the browser closes', async () => {
      const harness = await pausedAt(4000);
      harness.clock.advance(60_000);
      harness.browser.emit({
        kind: 'browser-closed',
        receivedAt: START_MS + 64_000,
        pageId: 'page1',
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(harness.saves.at(-1)).toMatchObject({
        status: 'complete',
        durationMs: 4000,
      });
    });

    it('ends when the last page closes while paused', async () => {
      const harness = await pausedAt(4000);
      harness.browser.emit(pageClosedSignal(START_MS + 5000, 'page1'));
      await vi.advanceTimersByTimeAsync(0);
      expect(harness.updates.at(-1)?.isClosed).toBe(true);
    });

    it('ignores pause and resume once the run ended', async () => {
      const harness = await begin();
      await harness.live.stop();
      const count = harness.updates.length;
      harness.live.pause();
      await harness.live.resume();
      expect(harness.updates).toHaveLength(count);
    });
  });

  describe('certificate requests', () => {
    it('are still collected and saved while paused', async () => {
      const harness = await pausedAt(1000);
      harness.browser.emit({ kind: 'certificate-requested', origin: SECURE });
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(harness.saves.at(-1)?.certificateRequests).toEqual([SECURE]);
    });

    it('collects another origin the same way after a pause too', async () => {
      const harness = await pausedAt(1000);
      harness.browser.emit({ kind: 'certificate-requested', origin: SECURE });
      harness.clock.advance(1000);
      await harness.live.resume();
      harness.browser.emit({
        kind: 'certificate-requested',
        origin: 'https://other.test',
      });
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(harness.saves.at(-1)?.certificateRequests).toEqual([
        SECURE,
        'https://other.test',
      ]);
    });
  });

  describe('a crash while paused', () => {
    it('reports the notice and stores nothing', async () => {
      const harness = await pausedAt(1000);
      harness.browser.emit({ kind: 'page-crashed', pageId: 'page1' });
      expect(harness.updates.at(-1)).toMatchObject({
        hasCrashedPage: true,
        isPaused: true,
        events: [],
      });
    });
  });

  describe('dialogs', () => {
    const opened = {
      kind: 'dialog-opened',
      receivedAt: START_MS + 500,
      pageId: 'page1',
      dialogType: 'confirm',
      message: 'Sure?',
      ordinal: 1,
      defaultValue: '',
    } as const;
    const answer = { action: 'accept', promptText: null } as const;

    it('answers in the browser, clears the prompt and records nothing while paused', async () => {
      const harness = await begin();
      harness.browser.emit(opened);
      harness.live.pause();
      await harness.live.respondToDialog(answer);
      expect(harness.browser.respond).toHaveBeenCalledWith(answer);
      expect(harness.updates.at(-1)).toMatchObject({
        pendingDialog: null,
        events: [],
      });
      await harness.live.resume();
      expect(kinds(harness)).toEqual([]);
    });

    it('records a dialog opened while paused and answered after the resume', async () => {
      const harness = await pausedAt(1000);
      harness.clock.advance(500);
      harness.browser.emit({ ...opened, receivedAt: START_MS + 1500 });
      harness.clock.advance(500);
      await harness.live.resume();
      await harness.live.respondToDialog(answer);
      expect(kinds(harness)).toEqual(['dialog']);
    });

    it('omits a post-resume answer for a dialog opened by an unrecorded paused action', async () => {
      const harness = await pausedAt(1000);
      click(harness, 1200);
      harness.browser.emit({ ...opened, receivedAt: START_MS + 1300 });
      harness.clock.advance(500);
      await harness.live.resume();
      await harness.live.respondToDialog(answer);

      expect(kinds(harness)).toEqual([]);
      expect(harness.updates.at(-1)?.pendingDialog).toBeNull();
    });

    it('omits a dialog opened after resume by an unrecorded paused action', async () => {
      const harness = await pausedAt(1000);
      click(harness, 1200);
      harness.clock.advance(500);
      await harness.live.resume();
      harness.browser.emit({ ...opened, receivedAt: START_MS + 1600 });
      await harness.live.respondToDialog(answer);

      expect(kinds(harness)).toEqual([]);
      expect(harness.updates.at(-1)?.pendingDialog).toBeNull();
    });

    it('omits a native answer for a dialog opened after resume by a paused action', async () => {
      const harness = await pausedAt(1000);
      click(harness, 1200);
      harness.clock.advance(500);
      await harness.live.resume();
      harness.browser.emit({ ...opened, receivedAt: START_MS + 1600 });
      harness.browser.emit({
        kind: 'dialog-closed',
        receivedAt: START_MS + 1700,
        pageId: 'page1',
        dialogType: 'confirm',
        message: 'Sure?',
        defaultValue: '',
        ordinal: 1,
        action: 'accept',
        promptText: null,
      });

      expect(kinds(harness)).toEqual([]);
    });

    it('records a dialog opened by a recorded action after resume', async () => {
      const harness = await pausedAt(1000);
      click(harness, 1200);
      harness.clock.advance(500);
      await harness.live.resume();
      click(harness, 1600);
      harness.browser.emit({ ...opened, receivedAt: START_MS + 1700 });
      await harness.live.respondToDialog(answer);

      expect(kinds(harness)).toEqual(['click', 'dialog']);
    });
  });
});
