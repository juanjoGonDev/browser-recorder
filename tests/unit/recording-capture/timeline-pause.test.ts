import { describe, expect, it } from 'vitest';
import type { PageSignal } from '../../../src/recording-capture/application/ports/browser-launcher.ts';
import type { Timeline } from '../../../src/recording-capture/application/session-timeline.ts';
import { createTimeline } from '../../../src/recording-capture/application/session-timeline.ts';
import {
  applyGatedSignal,
  elapsedMs,
  pauseTimeline,
  resumeTimeline,
} from '../../../src/recording-capture/application/timeline-pause.ts';
import type { CapturedEvent } from '../../../src/recording-capture/domain/captured-event.ts';
import {
  clickPayload,
  domSignal,
  navigationSignal as signalFromSupport,
  pageClosedSignal,
  pageOpenedSignal,
} from '../../support/session-signals.ts';

const T0 = 1000;

type NavigationOptions = Parameters<typeof signalFromSupport>[2] & {
  readonly entryId?: number | null;
};

function navigationSignal(
  receivedAt: number,
  url: string,
  options: NavigationOptions = {},
): PageSignal {
  const { entryId, ...signalOptions } = options;
  return Object.assign(signalFromSupport(receivedAt, url, signalOptions), {
    entryId: entryId ?? null,
  });
}

const BACK = { navigationType: 'back_forward' } as const;

/** A history entry whose ID equals its index, for tests that need identity. */
function knownEntry(index: number) {
  return { entryIndex: index, entryId: index };
}

/** A Back or Forward to a history entry of known identity. */
function traverseTo(receivedAt: number, url: string, index: number) {
  return navigationSignal(receivedAt, url, { ...BACK, ...knownEntry(index) });
}

function feed(timeline: Timeline, signals: readonly PageSignal[]): Timeline {
  return signals.reduce(applyGatedSignal, timeline);
}

function kinds(timeline: Timeline): string[] {
  return timeline.events.map((event) => event.kind);
}

function pausedCloseAfterLateSignal(signal: PageSignal): Timeline {
  const start = feed(createTimeline(T0), [
    navigationSignal(1100, 'https://a.test/start'),
    pageOpenedSignal(1200, 'page2', 'https://b.test/'),
  ]);
  const paused = feed(pauseTimeline(start, 2000), [
    pageClosedSignal(2300, 'page2'),
    signal,
  ]);
  return resumeTimeline(paused, 3000);
}

function hoverPayload(ageMs: number): CapturedEvent {
  return { kind: 'hover', ageMs, description: 'menu "M"' };
}

describe('src/recording-capture/application/timeline-pause.ts', () => {
  describe('pauseTimeline', () => {
    it('freezes the pause instant', () => {
      const paused = pauseTimeline(createTimeline(T0), 4000);
      expect(paused.pause?.pausedAtMs).toBe(4000);
    });

    it('captures the pages as recorded at the pause', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/'),
      ]);
      const paused = pauseTimeline(start, 4000);
      expect(paused.pause?.recordedPages.get('page1')).toEqual({
        url: 'https://a.test/',
        isOpen: true,
        openerPageId: null,
      });
    });

    it('does nothing when it is already paused', () => {
      const paused = pauseTimeline(createTimeline(T0), 4000);
      expect(pauseTimeline(paused, 9000)).toBe(paused);
    });
  });

  describe('clock', () => {
    it('measures from the start while running', () => {
      expect(elapsedMs(createTimeline(T0), 3500)).toBe(2500);
    });

    it('stays frozen at the pause start while paused', () => {
      const paused = pauseTimeline(createTimeline(T0), 4000);
      expect(elapsedMs(paused, 64_000)).toBe(3000);
    });

    it('leaves no gap after a 30 s pause', () => {
      const paused = pauseTimeline(createTimeline(T0), 2000);
      const resumed = resumeTimeline(paused, 32_000);
      expect(elapsedMs(resumed, 33_000)).toBe(2000);
      const after = feed(resumed, [domSignal(33_000, clickPayload())]);
      expect(after.events).toMatchObject([{ kind: 'click', offsetMs: 2000 }]);
    });

    it('adds up several pauses', () => {
      const first = pauseTimeline(createTimeline(T0), 3000);
      const second = pauseTimeline(resumeTimeline(first, 13_000), 18_000);
      const resumed = resumeTimeline(second, 38_000);
      expect(elapsedMs(resumed, 40_000)).toBe(9000);
    });

    it('stamps a delayed pre-pause action against the origin at receipt', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start'),
      ]);
      const paused = pauseTimeline(start, 2000);
      const resumed = resumeTimeline(paused, 12_000);
      const after = feed(resumed, [domSignal(1900, clickPayload())]);

      expect(after.events.at(-1)).toMatchObject({
        kind: 'click',
        offsetMs: 900,
      });
    });

    it('does not move the clock when resuming a run that is not paused', () => {
      const running = createTimeline(T0);
      expect(resumeTimeline(running, 9000)).toBe(running);
    });
  });

  describe('while paused', () => {
    it('drops DOM signals and leaves the action clock untouched', () => {
      const paused = pauseTimeline(createTimeline(T0), 2000);
      const after = feed(paused, [domSignal(2500, clickPayload())]);
      expect(after.events).toEqual([]);
      expect(after.lastActionAtMs).toBeNull();
      expect(after.pause?.triggeredPageIds).toEqual(new Set(['page1']));
    });

    it('drops a dialog the browser answered itself', () => {
      const paused = pauseTimeline(createTimeline(T0), 2000);
      const after = feed(paused, [
        {
          kind: 'dialog-closed',
          receivedAt: 2500,
          pageId: 'page1',
          dialogType: 'alert',
          message: 'Hi',
          defaultValue: '',
          ordinal: 1,
          action: 'accept',
          promptText: null,
        },
      ]);
      expect(after.events).toEqual([]);
    });

    it('tracks navigations without recording them', () => {
      const paused = pauseTimeline(createTimeline(T0), 2000);
      const after = feed(paused, [
        navigationSignal(2500, 'https://a.test/next'),
        navigationSignal(2600, 'https://a.test/final'),
      ]);
      expect(after.events).toEqual([]);
      expect(after.lastOffsetMs).toBe(0);
      expect(after.navigation.get('page1')?.url).toBe('https://a.test/final');
    });

    it('tracks opened and closed pages without recording them', () => {
      const paused = pauseTimeline(createTimeline(T0), 2000);
      const after = feed(paused, [
        pageOpenedSignal(2300, 'page2'),
        pageClosedSignal(2400, 'page2'),
      ]);
      expect(after.events).toEqual([]);
      expect(after.pages.get('page2')?.isOpen).toBe(false);
    });

    it('records a navigation received before pause even when delivered during it', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start'),
      ]);
      const paused = pauseTimeline(start, 2000);
      const after = feed(paused, [
        navigationSignal(1900, 'https://a.test/pre-pause'),
      ]);

      expect(kinds(after)).toEqual(['goto', 'wait-for-url']);
      expect(resumeTimeline(after, 3000).events).toHaveLength(2);
    });

    it('records a page opened before pause only once when delivered during it', () => {
      const paused = pauseTimeline(createTimeline(T0), 2000);
      const after = feed(paused, [
        pageOpenedSignal(1900, 'page2', 'https://a.test/popup'),
      ]);

      expect(kinds(after)).toEqual(['page-opened']);
      expect(resumeTimeline(after, 3000).events).toHaveLength(1);
    });

    it('records a dialog close received before pause when delivered during it', () => {
      const paused = pauseTimeline(createTimeline(T0), 2000);
      const after = feed(paused, [
        {
          kind: 'dialog-closed',
          receivedAt: 1900,
          pageId: 'page1',
          dialogType: 'confirm',
          message: 'Continue?',
          defaultValue: '',
          ordinal: 1,
          action: 'accept',
          promptText: null,
        },
      ]);

      expect(kinds(after)).toEqual(['dialog']);
      expect(resumeTimeline(after, 3000).events).toHaveLength(1);
    });

    it('still ends when the last page closes', () => {
      const paused = pauseTimeline(createTimeline(T0), 2000);
      const after = feed(paused, [pageClosedSignal(2400, 'page1')]);
      expect(after.hasEnded).toBe(true);
      expect(after.events).toEqual([]);
    });
  });

  describe('resumeTimeline reconciliation', () => {
    it('appends one goto to the last URL at the resume offset', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/'),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        navigationSignal(2500, 'https://a.test/next'),
        navigationSignal(2600, 'https://a.test/final'),
      ]);
      const resumed = resumeTimeline(paused, 62_000);
      expect(resumed.events).toMatchObject([
        { kind: 'goto', url: 'https://a.test/', offsetMs: 100 },
        { kind: 'goto', url: 'https://a.test/final', offsetMs: 1000 },
      ]);
      expect(resumed.pause).toBeNull();
    });

    it('uses the destination when Back enters history omitted during a pause', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/', knownEntry(0)),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        navigationSignal(2500, 'https://a.test/b', knownEntry(1)),
        navigationSignal(2600, 'https://a.test/c', knownEntry(2)),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      const backed = feed(resumed, [traverseTo(3100, 'https://a.test/b', 1)]);

      expect(backed.events.at(-1)).toMatchObject({
        kind: 'goto',
        url: 'https://a.test/b',
      });
    });

    it('keeps Back when one paused navigation leaves replay history aligned', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/', knownEntry(0)),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        navigationSignal(2500, 'https://a.test/b', knownEntry(1)),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      const backed = feed(resumed, [traverseTo(3100, 'https://a.test/', 0)]);

      expect(backed.events.at(-1)).toMatchObject({ kind: 'go-back' });
    });

    it('uses the destination after traversing existing history while paused', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/', knownEntry(0)),
        navigationSignal(2200, 'https://a.test/b', knownEntry(1)),
        navigationSignal(3300, 'https://a.test/c', knownEntry(2)),
      ]);
      const paused = feed(pauseTimeline(start, 4000), [
        traverseTo(4500, 'https://a.test/b', 1),
      ]);
      const resumed = resumeTimeline(paused, 5000);
      const forwarded = feed(resumed, [
        traverseTo(5100, 'https://a.test/c', 2),
      ]);

      expect(forwarded.events.at(-1)).toMatchObject({
        kind: 'goto',
        url: 'https://a.test/c',
      });
    });

    it('keeps Back when paused traversal returns to aligned history', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/', knownEntry(0)),
        navigationSignal(2200, 'https://a.test/b', knownEntry(1)),
        navigationSignal(3300, 'https://a.test/c', knownEntry(2)),
      ]);
      const paused = feed(pauseTimeline(start, 4000), [
        traverseTo(4500, 'https://a.test/b', 1),
        traverseTo(4600, 'https://a.test/c', 2),
      ]);
      const resumed = resumeTimeline(paused, 5000);
      const backed = feed(resumed, [traverseTo(5100, 'https://a.test/b', 1)]);

      expect(backed.events.at(-1)).toMatchObject({ kind: 'go-back' });
    });

    it('invalidates a paused forward branch even when its final URL is unchanged', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/a', knownEntry(0)),
        navigationSignal(2200, 'https://a.test/b', knownEntry(1)),
        navigationSignal(3300, 'https://a.test/c', knownEntry(2)),
      ]);
      const paused = feed(pauseTimeline(start, 4000), [
        traverseTo(4500, 'https://a.test/a', 0),
        navigationSignal(5000, 'https://a.test/c', {
          entryIndex: 1,
          entryId: 3,
        }),
      ]);
      const resumed = resumeTimeline(paused, 6000);
      const history = resumed.navigation.get('page1')?.replayHistory;
      const traversed = feed(resumed, [
        traverseTo(6100, 'https://a.test/a', 0),
        navigationSignal(6200, 'https://a.test/c', {
          navigationType: 'back_forward',
          entryIndex: 1,
          entryId: 3,
        }),
      ]);

      expect(resumed.events.at(-1)).toMatchObject({
        kind: 'goto',
        url: 'https://a.test/c',
      });
      expect(history?.entries.map((entry) => entry.liveEntryId)).toEqual([
        0,
        null,
        3,
      ]);
      expect(traversed.events.slice(-4).map((event) => event.kind)).toEqual([
        'go-back',
        'go-back',
        'go-forward',
        'go-forward',
      ]);
    });

    it('keeps native Back when a paused action caused no navigation', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/a', knownEntry(0)),
        navigationSignal(2200, 'https://a.test/b', knownEntry(1)),
      ]);
      const paused = feed(pauseTimeline(start, 3000), [
        domSignal(3100, clickPayload()),
      ]);
      const resumed = resumeTimeline(paused, 4000);
      const backed = feed(resumed, [traverseTo(4100, 'https://a.test/a', 0)]);

      expect(backed.events.at(-1)).toMatchObject({ kind: 'go-back' });
    });

    it('waits for a delayed navigation after a recorded post-resume action', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start', { entryIndex: 0 }),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        domSignal(2100, clickPayload()),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      const after = feed(resumed, [
        domSignal(4500, clickPayload()),
        navigationSignal(5001, 'https://a.test/destination', {
          entryIndex: 1,
          isPageInitiated: true,
        }),
      ]);

      expect(after.events.at(-1)).toMatchObject({
        kind: 'wait-for-url',
        url: 'https://a.test/destination',
      });
    });

    it('re-arms the trigger after another paused click follows navigation', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start', {
          entryIndex: 0,
          entryId: 41,
        }),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        domSignal(2100, clickPayload()),
        navigationSignal(2200, 'https://a.test/first', {
          entryIndex: 1,
          entryId: 42,
        }),
        domSignal(2300, clickPayload()),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      const after = feed(resumed, [
        navigationSignal(5000, 'https://a.test/second', {
          entryIndex: 2,
          entryId: 43,
          isPageInitiated: true,
        }),
      ]);

      expect(after.events.at(-1)).toMatchObject({
        kind: 'goto',
        url: 'https://a.test/second',
      });
    });

    it('preserves navigation attribution for a recent recorded action', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start', { entryIndex: 0 }),
      ]);
      const after = feed(start, [
        domSignal(3500, clickPayload()),
        navigationSignal(4000, 'https://a.test/destination', {
          entryIndex: 1,
          isPageInitiated: true,
        }),
      ]);

      expect(after.events.at(-1)).toMatchObject({
        kind: 'wait-for-url',
        url: 'https://a.test/destination',
      });
    });

    it('keeps a browser-started reload native while a paused trigger is pending', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start', { entryIndex: 0 }),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        domSignal(2100, clickPayload()),
        navigationSignal(2200, 'https://a.test/start', {
          navigationType: 'reload',
          entryIndex: 0,
        }),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      const reloaded = feed(resumed, [
        navigationSignal(3100, 'https://a.test/start', {
          navigationType: 'reload',
          entryIndex: 0,
        }),
      ]);

      expect(reloaded.events.at(-1)).toMatchObject({ kind: 'reload' });
      expect(reloaded.pendingPausedNavigationTriggers).toEqual(
        new Set(['page1']),
      );
    });

    it('replays a same-URL page-initiated reload caused by a paused trigger', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start', { entryIndex: 0 }),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        domSignal(2100, clickPayload()),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      const reloaded = feed(resumed, [
        navigationSignal(3100, 'https://a.test/start', {
          navigationType: 'reload',
          entryIndex: 0,
          isPageInitiated: true,
        }),
      ]);

      expect(reloaded.events).toHaveLength(2);
      expect(reloaded.events.at(-1)).toMatchObject({
        kind: 'goto',
        url: 'https://a.test/start',
        offsetMs: 1100,
      });
    });

    it('keeps a pending trigger through an unrelated native Back', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/a', {
          entryIndex: 0,
          entryId: 80,
        }),
        navigationSignal(2200, 'https://a.test/b', {
          entryIndex: 1,
          entryId: 81,
        }),
      ]);
      const paused = feed(pauseTimeline(start, 3000), [
        domSignal(3100, clickPayload()),
      ]);
      const resumed = resumeTimeline(paused, 4000);
      const backed = feed(resumed, [
        navigationSignal(4100, 'https://a.test/a', {
          navigationType: 'back_forward',
          entryIndex: 0,
          entryId: 80,
        }),
      ]);
      const after = feed(backed, [
        navigationSignal(5001, 'https://a.test/c', {
          entryIndex: 1,
          entryId: 82,
          isPageInitiated: true,
        }),
      ]);

      expect(backed.events.at(-1)).toMatchObject({ kind: 'go-back' });
      expect(after.events.at(-1)).toMatchObject({
        kind: 'goto',
        url: 'https://a.test/c',
      });
    });

    it('keeps a pending trigger through an unrelated Back during the pause', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/a', {
          entryIndex: 0,
          entryId: 80,
        }),
        navigationSignal(2200, 'https://a.test/b', {
          entryIndex: 1,
          entryId: 81,
        }),
      ]);
      const paused = feed(pauseTimeline(start, 3000), [
        domSignal(3100, clickPayload()),
        navigationSignal(3200, 'https://a.test/a', {
          navigationType: 'back_forward',
          entryIndex: 0,
          entryId: 80,
        }),
      ]);
      const resumed = resumeTimeline(paused, 4000);
      const after = feed(resumed, [
        navigationSignal(5001, 'https://a.test/c', {
          entryIndex: 1,
          entryId: 82,
          isPageInitiated: true,
        }),
      ]);

      expect(after.events.at(-1)).toMatchObject({
        kind: 'goto',
        url: 'https://a.test/c',
      });
    });

    it('appends page-opened and page-closed for tabs changed while paused', () => {
      const start = feed(createTimeline(T0), [
        pageOpenedSignal(1100, 'page2', 'https://b.test/'),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        pageOpenedSignal(2300, 'page3'),
        pageClosedSignal(2400, 'page2'),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      expect(kinds(resumed)).toEqual([
        'page-opened',
        'page-opened',
        'page-closed',
      ]);
    });

    it('appends nothing when no page changed', () => {
      const recorded = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/'),
      ]);
      const paused = pauseTimeline(recorded, 2000);
      expect(resumeTimeline(paused, 9000).events).toEqual(recorded.events);
    });

    it('keeps an unrelated paused close visible after a delayed pre-pause navigation', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start'),
        pageOpenedSignal(1200, 'page2', 'https://b.test/'),
      ]);
      const paused = pauseTimeline(start, 2000);
      const closed = feed(paused, [pageClosedSignal(2300, 'page2')]);
      const delayed = feed(closed, [
        navigationSignal(1900, 'https://a.test/pre-pause'),
      ]);

      const resumed = resumeTimeline(delayed, 3000);

      expect(resumed.events).toContainEqual({
        kind: 'page-closed',
        pageId: 'page2',
        offsetMs: 1000,
      });
    });

    it('keeps a paused close visible when navigation for that page arrives late', () => {
      const resumed = pausedCloseAfterLateSignal(
        navigationSignal(1900, 'https://b.test/pre-pause', {
          pageId: 'page2',
        }),
      );

      expect(resumed.events).toContainEqual({
        kind: 'page-closed',
        pageId: 'page2',
        offsetMs: 1000,
      });
    });

    it('keeps a paused close visible when a pre-pause click arrives late', () => {
      const resumed = pausedCloseAfterLateSignal(
        domSignal(1900, clickPayload(), { pageId: 'page2' }),
      );

      expect(resumed.events).toContainEqual({
        kind: 'page-closed',
        pageId: 'page2',
        offsetMs: 1000,
      });
    });

    it('keeps a paused close visible when a pre-pause dialog answer arrives late', () => {
      const resumed = pausedCloseAfterLateSignal({
        kind: 'dialog-closed',
        receivedAt: 1900,
        pageId: 'page2',
        dialogType: 'confirm',
        message: 'Continue?',
        defaultValue: '',
        ordinal: 1,
        action: 'accept',
        promptText: null,
      });

      expect(resumed.events).toContainEqual({
        kind: 'page-closed',
        pageId: 'page2',
        offsetMs: 1000,
      });
    });

    it('retains the recorded-action cause for a popup opened while paused', () => {
      const start = feed(createTimeline(T0), [domSignal(1500, clickPayload())]);
      const paused = feed(pauseTimeline(start, 2000), [
        pageOpenedSignal(2100, 'page2', 'about:blank'),
        navigationSignal(2200, 'https://a.test/popup', {
          pageId: 'page2',
          entryIndex: 0,
        }),
      ]);

      expect(resumeTimeline(paused, 3000).events.at(-1)).toMatchObject({
        kind: 'page-opened',
        pageId: 'page2',
        cause: 'action',
      });
    });

    it('records no wait-for-url after a click that happened while paused', () => {
      const paused = feed(pauseTimeline(createTimeline(T0), 2000), [
        domSignal(2400, clickPayload()),
        navigationSignal(2500, 'https://a.test/next', {
          isPageInitiated: true,
        }),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      expect(kinds(resumed)).toEqual(['goto']);
    });

    it('uses a destination after a paused click commits after resume', () => {
      const paused = feed(pauseTimeline(createTimeline(T0), 2000), [
        domSignal(2400, clickPayload()),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      const after = feed(resumed, [
        navigationSignal(3100, 'https://a.test/next', {
          entryIndex: 1,
          isPageInitiated: true,
        }),
      ]);

      expect(after.events.at(-1)).toMatchObject({
        kind: 'goto',
        url: 'https://a.test/next',
      });
    });

    it('keeps an independent same-URL history entry from consuming a paused trigger', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start', {
          entryIndex: 0,
          entryId: 31,
        }),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        domSignal(2100, clickPayload()),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      const pushed = feed(resumed, [
        navigationSignal(3100, 'https://a.test/start', {
          navigationType: 'push',
          entryIndex: 1,
          entryId: 32,
        }),
      ]);
      const navigated = feed(pushed, [
        navigationSignal(3200, 'https://a.test/destination', {
          entryIndex: 2,
          entryId: 33,
          isPageInitiated: true,
        }),
      ]);

      expect(pushed.events).toHaveLength(1);
      expect(
        pushed.navigation.get('page1')?.replayHistory.entries,
      ).toHaveLength(1);
      expect(pushed.pendingPausedNavigationTriggers).toEqual(
        new Set(['page1']),
      );
      expect(navigated.events.at(-1)).toMatchObject({
        kind: 'goto',
        url: 'https://a.test/destination',
      });
    });

    it.each(['page1' as const, null])(
      'does not attribute a popup to another page action or a paused click, opener %s',
      (openerPageId) => {
        const start = feed(createTimeline(T0), [
          pageOpenedSignal(1100, 'page2', 'https://b.test/'),
          domSignal(1900, clickPayload(), { pageId: 'page2' }),
        ]);
        const popup = pageOpenedSignal(2200, 'page3', 'https://a.test/popup');
        const paused = feed(pauseTimeline(start, 2000), [
          domSignal(2100, clickPayload()),
          Object.assign(popup, { openerPageId }),
        ]);
        const resumed = resumeTimeline(paused, 3000);

        expect(resumed.events).toContainEqual(
          expect.objectContaining({ pageId: 'page3', cause: 'user' }),
        );
      },
    );

    it('reconciles an action-opened popup without replacing its POST result', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/start'),
        domSignal(1900, clickPayload()),
      ]);
      const paused = feed(pauseTimeline(start, 2000), [
        pageOpenedSignal(2100, 'page2', 'about:blank'),
        navigationSignal(2200, 'https://a.test/post-result', {
          pageId: 'page2',
          entryIndex: 0,
          entryId: 90,
        }),
      ]);
      const resumed = resumeTimeline(paused, 3000);
      const popupEvents = resumed.events.filter(
        (event) => event.pageId === 'page2',
      );

      expect(popupEvents).toEqual([
        expect.objectContaining({ kind: 'page-opened', cause: 'action' }),
      ]);
    });

    it.each([
      { when: 'after the resume', pausedPaths: ['a'], laterPaths: ['b'] },
      { when: 'while paused', pausedPaths: ['a', 'b'], laterPaths: [] },
    ])(
      'goes back natively to the page a paused action opened, moved on $when',
      ({ pausedPaths, laterPaths }) => {
        const popupAt = (receivedAt: number, path: string, index: number) =>
          navigationSignal(receivedAt, `https://a.test/${path}`, {
            pageId: 'page2',
            entryIndex: index,
            entryId: 20 + index,
          });
        const start = feed(createTimeline(T0), [
          domSignal(1900, clickPayload()),
        ]);
        const paused = feed(pauseTimeline(start, 2000), [
          pageOpenedSignal(2100, 'page2', 'about:blank'),
          ...pausedPaths.map((path, index) =>
            popupAt(2200 + index * 100, path, index),
          ),
        ]);
        const back = feed(resumeTimeline(paused, 3000), [
          ...laterPaths.map((path) => popupAt(6000, path, 1)),
          navigationSignal(8000, 'https://a.test/a', {
            pageId: 'page2',
            ...BACK,
            entryIndex: 0,
            entryId: 20,
          }),
        ]);

        expect(kinds(back).slice(-2)).toEqual(['goto', 'go-back']);
      },
    );

    it('keeps the recorded URL for a late pre-pause click, not a navigation', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/a', knownEntry(0)),
        navigationSignal(3000, 'https://a.test/b', knownEntry(1)),
      ]);
      const backed = feed(pauseTimeline(start, 5000), [
        traverseTo(5100, 'https://a.test/a', 0),
        domSignal(4900, clickPayload()),
      ]);
      const navigated = feed(pauseTimeline(start, 5000), [
        navigationSignal(4900, 'https://a.test/c', knownEntry(2)),
      ]);
      const gotoUrls = (timeline: Timeline) =>
        resumeTimeline(timeline, 6000).events.flatMap((event) =>
          event.kind === 'goto' ? [event.url] : [],
        );

      expect([backed, navigated].map(gotoUrls)).toEqual([
        ['https://a.test/a', 'https://a.test/b', 'https://a.test/a'],
        ['https://a.test/a', 'https://a.test/b', 'https://a.test/c'],
      ]);
    });
  });

  describe('stale hovers', () => {
    function resumedAt(nowMs: number): Timeline {
      return resumeTimeline(pauseTimeline(createTimeline(T0), 2000), nowMs);
    }

    it('drops a hover traced before the resume', () => {
      const resumed = resumedAt(10_000);
      const after = feed(resumed, [domSignal(10_100, hoverPayload(5000))]);
      expect(after.events).toEqual([]);
    });

    it('keeps a hover traced after the resume', () => {
      const resumed = resumedAt(10_000);
      const after = feed(resumed, [domSignal(10_500, hoverPayload(100))]);
      expect(kinds(after)).toEqual(['hover']);
    });

    it('never drops a click by age, however late it was reported', () => {
      const resumed = resumedAt(10_000);
      const after = feed(resumed, [domSignal(10_100, clickPayload(5000))]);
      expect(kinds(after)).toEqual(['click']);
    });

    it('drops nothing by age when the run never paused', () => {
      const after = feed(createTimeline(T0), [
        domSignal(1500, hoverPayload(400)),
      ]);
      expect(kinds(after)).toEqual(['hover']);
    });

    it('drops a stale hover delivered only after the next pause began', () => {
      const pausedAgain = pauseTimeline(resumedAt(10_000), 10_200);
      const stale = feed(pausedAgain, [domSignal(10_100, hoverPayload(5000))]);
      const fresh = feed(pausedAgain, [domSignal(10_100, hoverPayload(50))]);
      const click = feed(pausedAgain, [domSignal(10_100, clickPayload(5000))]);
      expect([stale, fresh, click].map(kinds)).toEqual([
        [],
        ['hover'],
        ['click'],
      ]);
    });
  });
});
