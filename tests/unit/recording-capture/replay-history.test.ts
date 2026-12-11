import { describe, expect, it } from 'vitest';
import type { PageSignal } from '../../../src/recording-capture/application/ports/browser-launcher.ts';
import { changedEntriesDuringPause } from '../../../src/recording-capture/application/paused-history-changes.ts';
import { createTimeline } from '../../../src/recording-capture/application/session-timeline.ts';
import type { Timeline } from '../../../src/recording-capture/application/session-timeline.ts';
import {
  applyGatedSignal,
  pauseTimeline,
  resumeTimeline,
} from '../../../src/recording-capture/application/timeline-pause.ts';
import type { NavigationStep } from '../../../src/recording-capture/domain/classify-navigation.ts';
import {
  emptyReplayHistory,
  replayTraversalSteps,
  recordReplayStep as recordReplayStepWithContext,
} from '../../../src/recording-capture/domain/replay-history.ts';
import type {
  LiveHistoryEntry,
  ReplayHistory,
} from '../../../src/recording-capture/domain/replay-history.ts';

function recordReplayStep(
  history: ReplayHistory,
  entry: LiveHistoryEntry,
  step: NavigationStep,
): ReplayHistory {
  return recordReplayStepWithContext(history, entry, { step });
}

describe('src/recording-capture/domain/replay-history.ts', () => {
  it('invalidates an earlier mapping when a new entry reuses its live index', () => {
    const first = recordReplayStep(
      emptyReplayHistory(),
      { id: 0, url: 'https://a.test/' },
      {
        kind: 'goto',
        url: 'https://a.test/',
      },
    );
    const current = recordReplayStep(
      first,
      { id: 1, url: 'https://a.test/old' },
      { kind: 'goto', url: 'https://a.test/old' },
    );
    const replacement = recordReplayStep(
      current,
      { id: 1, url: 'https://a.test/new' },
      { kind: 'goto', url: 'https://a.test/new' },
    );

    expect(replacement.entries).toEqual([
      { liveEntryId: 0, url: 'https://a.test/' },
      { liveEntryId: null, url: 'https://a.test/old' },
      { liveEntryId: 1, url: 'https://a.test/new' },
    ]);
    expect(replacement.currentIndex).toBe(2);
  });

  it('preserves the cursor when a waited navigation replaces the current entry', () => {
    const first = recordReplayStep(
      emptyReplayHistory(),
      { id: 0, url: 'https://a.test/' },
      { kind: 'goto', url: 'https://a.test/' },
    );
    const current = recordReplayStep(
      first,
      { id: 1, url: 'https://a.test/old' },
      { kind: 'goto', url: 'https://a.test/old' },
    );
    const replacement = recordReplayStep(
      current,
      { id: 1, url: 'https://a.test/new' },
      { kind: 'wait-for-url', url: 'https://a.test/new' },
    );

    expect(replacement.currentIndex).toBe(current.currentIndex);
    expect(replacement.entries.at(-1)).toEqual({
      liveEntryId: 1,
      url: 'https://a.test/new',
    });
  });

  it('does not append a replay position for a forced goto to the current URL', () => {
    const first = recordReplayStep(
      emptyReplayHistory(),
      { id: 0, url: 'https://a.test/' },
      { kind: 'goto', url: 'https://a.test/' },
    );
    const sameUrl = recordReplayStep(
      first,
      { id: 1, url: 'https://a.test/' },
      { kind: 'goto', url: 'https://a.test/' },
    );

    expect(sameUrl.currentIndex).toBe(first.currentIndex);
    expect(sameUrl.entries).toEqual([
      { liveEntryId: 1, url: 'https://a.test/' },
    ]);
  });

  it('rebinds an ID without leaving a stale mapping at an earlier position', () => {
    const first = recordReplayStep(
      emptyReplayHistory(),
      { id: 41, url: 'https://a.test/first' },
      { kind: 'goto', url: 'https://a.test/first' },
    );
    const second = recordReplayStep(
      first,
      { id: 42, url: 'https://a.test/second' },
      { kind: 'goto', url: 'https://a.test/second' },
    );
    const rebound = recordReplayStep(
      second,
      { id: 41, url: 'https://a.test/second' },
      { kind: 'goto', url: 'https://a.test/second' },
    );

    expect(rebound.entries.map((entry) => entry.liveEntryId)).toEqual([
      null,
      41,
    ]);
  });

  it('falls back to the destination when traversal entry identity is unknown', () => {
    expect(
      replayTraversalSteps({
        history: emptyReplayHistory(),
        navigationType: 'back_forward',
        previousLiveIndex: null,
        liveIndex: null,
        previousLiveEntryId: null,
        liveEntryId: null,
        url: 'https://a.test/destination',
      }),
    ).toEqual([{ kind: 'goto', url: 'https://a.test/destination' }]);
  });

  it('uses stable entry IDs even when the browser history index shifted', () => {
    const first = recordReplayStep(
      emptyReplayHistory(),
      { id: 80, url: 'https://a.test/a' },
      { kind: 'goto', url: 'https://a.test/a' },
    );
    const second = recordReplayStep(
      first,
      { id: 81, url: 'https://a.test/b' },
      { kind: 'goto', url: 'https://a.test/b' },
    );

    expect(
      replayTraversalSteps({
        history: second,
        navigationType: 'back_forward',
        previousLiveIndex: 49,
        liveIndex: 48,
        previousLiveEntryId: 81,
        liveEntryId: 80,
        url: 'https://a.test/a',
      }),
    ).toEqual([{ kind: 'go-back' }]);
  });
});

const T0 = 1000;

type NavigationSignal = Extract<PageSignal, { kind: 'navigation' }>;

function navigationSignal(
  receivedAt: number,
  url: string,
  options: {
    readonly navigationType?: 'back_forward';
    readonly entryIndex: number;
    readonly entryId: number;
  },
): NavigationSignal {
  return {
    kind: 'navigation',
    receivedAt,
    pageId: 'page1',
    url,
    navigationType: options.navigationType ?? 'navigate',
    entryIndex: options.entryIndex,
    entryId: options.entryId,
    isPageInitiated: false,
  };
}

function traverseTo(receivedAt: number, url: string, index: number) {
  return navigationSignal(receivedAt, url, {
    navigationType: 'back_forward',
    entryIndex: index,
    entryId: index,
  });
}

function feed(timeline: Timeline, signals: readonly PageSignal[]): Timeline {
  return signals.reduce(applyGatedSignal, timeline);
}

const HISTORY: ReplayHistory = {
  entries: [0, 1, 2, 3].map((id) => ({
    liveEntryId: id,
    url: `https://a.test/${id}`,
  })),
  currentIndex: 1,
};

function changedBy(entryIndex: number, entryId: number): ReadonlySet<number> {
  const signal = navigationSignal(5000, 'https://a.test/x', {
    entryIndex,
    entryId,
  });
  const changed = changedEntriesDuringPause({
    navigation: new Map([
      [
        'page1',
        {
          entryId: 1,
          entryIndex: 1,
          url: 'https://a.test/1',
          replayHistory: HISTORY,
        },
      ],
    ]),
    signal,
    changed: new Map(),
  });
  return changed.get('page1') ?? new Set();
}

describe('src/recording-capture/application/paused-history-changes.ts', () => {
  describe('changedEntriesDuringPause', () => {
    it('invalidates only the replaced entry when the index did not move', () => {
      expect([...changedBy(1, 10)].sort()).toEqual([1, 10]);
    });

    it('also invalidates the forward entries of a push that opens a branch', () => {
      expect([...changedBy(2, 10)].sort()).toEqual([10, 2, 3]);
    });

    it('treats a commit at the history cap as a push, not a replacement', () => {
      const cap = navigationSignal(5000, 'https://a.test/x', {
        entryIndex: 49,
        entryId: 10,
      });
      const changed = changedEntriesDuringPause({
        navigation: new Map([
          [
            'page1',
            {
              entryId: 1,
              entryIndex: 49,
              url: 'https://a.test/1',
              replayHistory: HISTORY,
            },
          ],
        ]),
        signal: cap,
        changed: new Map(),
      });
      expect([...(changed.get('page1') ?? [])].sort()).toEqual([10, 2, 3]);
    });
  });

  describe('resumed timeline', () => {
    it('keeps forward entries when a paused navigation replaces the current one', () => {
      const start = feed(createTimeline(T0), [
        navigationSignal(1100, 'https://a.test/a', {
          entryIndex: 0,
          entryId: 0,
        }),
        navigationSignal(2200, 'https://a.test/b', {
          entryIndex: 1,
          entryId: 1,
        }),
        navigationSignal(3300, 'https://a.test/c', {
          entryIndex: 2,
          entryId: 2,
        }),
        navigationSignal(3400, 'https://a.test/d', {
          entryIndex: 3,
          entryId: 3,
        }),
        traverseTo(3500, 'https://a.test/c', 2),
        traverseTo(3600, 'https://a.test/b', 1),
      ]);
      const paused = feed(pauseTimeline(start, 4000), [
        navigationSignal(4300, 'https://a.test/temporary', {
          entryIndex: 1,
          entryId: 10,
        }),
        navigationSignal(4400, 'https://a.test/b', {
          entryIndex: 1,
          entryId: 11,
        }),
      ]);
      const resumed = resumeTimeline(paused, 5000);
      const forwarded = feed(resumed, [
        traverseTo(5100, 'https://a.test/c', 2),
      ]);

      expect(forwarded.events.at(-1)).toMatchObject({ kind: 'go-forward' });
    });
  });
});
