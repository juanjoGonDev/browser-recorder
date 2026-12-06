import { describe, expect, it } from 'vitest';
import {
  emptyReplayHistory,
  recordReplayStep,
} from '../../../src/recording-capture/domain/replay-history.ts';

describe('src/recording-capture/domain/replay-history.ts', () => {
  it('invalidates an earlier mapping when a new entry reuses its live index', () => {
    const first = recordReplayStep(emptyReplayHistory(), 0, {
      kind: 'goto',
      url: 'https://a.test/',
    });
    const current = recordReplayStep(first, 1, {
      kind: 'goto',
      url: 'https://a.test/old',
    });
    const replacement = recordReplayStep(current, 1, {
      kind: 'goto',
      url: 'https://a.test/new',
    });

    expect(replacement.liveEntryIndexes).toEqual([0, null, 1]);
    expect(replacement.currentIndex).toBe(2);
  });

  it('preserves the cursor when a waited navigation replaces the current entry', () => {
    const first = recordReplayStep(emptyReplayHistory(), 0, {
      kind: 'goto',
      url: 'https://a.test/',
    });
    const current = recordReplayStep(first, 1, {
      kind: 'goto',
      url: 'https://a.test/old',
    });
    const replacement = recordReplayStep(current, 1, {
      kind: 'wait-for-url',
      url: 'https://a.test/new',
    });

    expect(replacement).toEqual(current);
  });
});
