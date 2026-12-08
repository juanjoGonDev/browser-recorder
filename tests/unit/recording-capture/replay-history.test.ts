import { describe, expect, it } from 'vitest';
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
