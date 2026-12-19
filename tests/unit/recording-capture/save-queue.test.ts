import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createSaveQueue } from '../../../src/recording-capture/application/save-queue.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';

const DEBOUNCE_MS = 250;

function recordingNamed(name: string): Recording {
  return {
    schemaVersion: 2,
    name,
    slug: name,
    startUrl: null,
    createdAt: '2026-03-04T05:06:07.000Z',
    updatedAt: '2026-03-04T05:06:07.000Z',
    status: 'recording',
    durationMs: 0,
    display: { kind: 'window', width: 1280, height: 800 },
    browser: BRAVE_CHOICE,
    events: [],
  };
}

interface Pending {
  readonly recording: Recording;
  finish(): void;
}

/** A sink whose saves finish only when the test says so. */
function slowSink(): {
  readonly sink: { save(recording: Recording): Promise<void> };
  readonly started: Pending[];
} {
  const started: Pending[] = [];
  return {
    started,
    sink: {
      save: (recording) =>
        new Promise<void>((resolve) => {
          started.push({ recording, finish: resolve });
        }),
    },
  };
}

function instantSink(): {
  readonly sink: { save(recording: Recording): Promise<void> };
  readonly saved: Recording[];
} {
  const saved: Recording[] = [];
  return {
    saved,
    sink: {
      save: (recording) => {
        saved.push(recording);
        return Promise.resolve();
      },
    },
  };
}

describe('src/recording-capture/application/save-queue.ts', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('schedule', () => {
    it('saves once after the debounce window', async () => {
      const { sink, saved } = instantSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      queue.schedule(() => recordingNamed('a'));
      expect(saved).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(saved.map((recording) => recording.name)).toEqual(['a']);
    });

    it('saves once with the latest take when two schedules share a window', async () => {
      const { sink, saved } = instantSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      queue.schedule(() => recordingNamed('first'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS - 1);
      queue.schedule(() => recordingNamed('second'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(saved.map((recording) => recording.name)).toEqual(['second']);
    });

    it('takes the snapshot when the window closes, not when it was scheduled', async () => {
      const { sink, saved } = instantSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      let name = 'early';
      queue.schedule(() => recordingNamed(name));
      name = 'late';
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(saved.map((recording) => recording.name)).toEqual(['late']);
    });
  });

  describe('cancel', () => {
    it('drops a pending save', async () => {
      const { sink, saved } = instantSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      queue.schedule(() => recordingNamed('a'));
      queue.cancel();
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
      expect(saved).toHaveLength(0);
    });

    it('does nothing when nothing is pending', async () => {
      const { sink, saved } = instantSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      queue.cancel();
      queue.schedule(() => recordingNamed('a'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(saved).toHaveLength(1);
    });
  });

  describe('idle', () => {
    it('resolves only after an in-flight save finishes', async () => {
      const { sink, started } = slowSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      queue.schedule(() => recordingNamed('a'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      let isIdle = false;
      void queue.idle().then(() => {
        isIdle = true;
      });
      await vi.advanceTimersByTimeAsync(0);
      expect(isIdle).toBe(false);
      started[0]?.finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(isIdle).toBe(true);
    });

    it('survives a failed save', async () => {
      const queue = createSaveQueue(
        { save: () => Promise.reject(new Error('disk full')) },
        DEBOUNCE_MS,
      );
      queue.schedule(() => recordingNamed('a'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      await expect(queue.idle()).resolves.toBeUndefined();
    });
  });

  describe('overlap', () => {
    it('starts the second save only after the first finished', async () => {
      const { sink, started } = slowSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      queue.schedule(() => recordingNamed('one'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      queue.schedule(() => recordingNamed('two'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      expect(started.map((entry) => entry.recording.name)).toEqual(['one']);
      started[0]?.finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(started.map((entry) => entry.recording.name)).toEqual([
        'one',
        'two',
      ]);
    });
  });

  describe('saveNow', () => {
    it('saves at once and cancels the pending debounced save', async () => {
      const { sink, saved } = instantSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      queue.schedule(() => recordingNamed('debounced'));
      await queue.saveNow(recordingNamed('now'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS * 2);
      expect(saved.map((recording) => recording.name)).toEqual(['now']);
    });

    it('waits for an in-flight save before it writes', async () => {
      const { sink, started } = slowSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      queue.schedule(() => recordingNamed('one'));
      await vi.advanceTimersByTimeAsync(DEBOUNCE_MS);
      const done = queue.saveNow(recordingNamed('now'));
      await vi.advanceTimersByTimeAsync(0);
      expect(started).toHaveLength(1);
      started[0]?.finish();
      await vi.advanceTimersByTimeAsync(0);
      started[1]?.finish();
      await done;
      expect(started.map((entry) => entry.recording.name)).toEqual([
        'one',
        'now',
      ]);
    });

    it('serializes overlapping immediate writes and keeps idle pending', async () => {
      const { sink, started } = slowSink();
      const queue = createSaveQueue(sink, DEBOUNCE_MS);
      const first = queue.saveNow(recordingNamed('first'));
      const second = queue.saveNow(recordingNamed('second'));
      await vi.advanceTimersByTimeAsync(0);

      expect(started.map((entry) => entry.recording.name)).toEqual(['first']);
      let isIdle = false;
      void queue.idle().then(() => {
        isIdle = true;
      });
      started[0]?.finish();
      await vi.advanceTimersByTimeAsync(0);
      expect(started.map((entry) => entry.recording.name)).toEqual([
        'first',
        'second',
      ]);
      expect(isIdle).toBe(false);
      started[1]?.finish();
      await Promise.all([first, second, queue.idle()]);
      expect(isIdle).toBe(true);
    });

    it('reports a failed save to the caller and keeps the queue usable', async () => {
      let shouldFail = true;
      const saved: string[] = [];
      const queue = createSaveQueue(
        {
          save: (recording) => {
            if (shouldFail) return Promise.reject(new Error('disk full'));
            saved.push(recording.name);
            return Promise.resolve();
          },
        },
        DEBOUNCE_MS,
      );
      await expect(queue.saveNow(recordingNamed('bad'))).rejects.toThrow(
        'disk full',
      );
      shouldFail = false;
      await queue.saveNow(recordingNamed('good'));
      expect(saved).toEqual(['good']);
    });
  });
});
