import { describe, expect, it } from 'vitest';
import {
  toLiveRecordingView,
  toRecordingUpdateView,
} from '../../../src/composition/recording-views.ts';
import type {
  LiveRecording,
  RecordingUpdate,
} from '../../../src/recording-capture/application/recording-session.ts';
import type { RecordingUpdateView } from '../../../src/tui/domain/app-views.ts';

const open: RecordingUpdate = {
  events: [],
  pendingDialog: null,
  isClosed: false,
  isPaused: false,
  hasCrashedPage: false,
};
const closed: RecordingUpdate = { ...open, isClosed: true };

interface Calls {
  restarts: number;
  pauses: number;
  resumes: number;
}

function fakeLive(
  calls: Calls = { restarts: 0, pauses: 0, resumes: 0 },
  restart: () => Promise<void> = () => Promise.resolve(),
): {
  readonly live: LiveRecording;
  emit(update: RecordingUpdate): void;
} {
  const listeners: ((update: RecordingUpdate) => void)[] = [];
  return {
    emit: (update) => {
      for (const listener of listeners) listener(update);
    },
    live: {
      subscribe: (listener) => {
        listeners.push(listener);
        return () => undefined;
      },
      respondToDialog: () => Promise.resolve(),
      stop: () => Promise.reject(new Error('not used')),
      discard: () => Promise.resolve(),
      restart: () => {
        calls.restarts += 1;
        return restart();
      },
      pause: () => {
        calls.pauses += 1;
      },
      resume: () => {
        calls.resumes += 1;
        return Promise.resolve();
      },
    },
  };
}

function hooksFor(saved: () => readonly string[]) {
  return {
    stop: () => Promise.resolve(),
    discard: () => Promise.resolve(),
    savedCertificateRequests: saved,
  };
}

function viewWith(
  saved: () => readonly string[],
  stop = () => Promise.resolve(),
) {
  const fake = fakeLive();
  const view = toLiveRecordingView(
    fake.live,
    {
      stop,
      discard: () => Promise.resolve(),
      savedCertificateRequests: saved,
    },
    { initial: [] },
  );
  return { fake, view };
}

describe('src/composition/recording-views.ts', () => {
  describe('toRecordingUpdateView', () => {
    it('carries the given requests', () => {
      expect(
        toRecordingUpdateView(closed, ['https://c.test']).certificateRequests,
      ).toEqual(['https://c.test']);
    });

    it('keeps the events, dialog and closed flag', () => {
      expect(toRecordingUpdateView(open, [])).toEqual({
        events: [],
        pendingDialog: null,
        isClosed: false,
        isPaused: false,
        hasCrashedPage: false,
        certificateRequests: [],
      });
    });

    it('maps the pause and crash flags', () => {
      const view = toRecordingUpdateView(
        { ...open, isPaused: true, hasCrashedPage: true },
        [],
      );
      expect([view.isPaused, view.hasCrashedPage]).toEqual([true, true]);
    });

    it('carries warnings from a renewed plan', () => {
      const update = { ...open, warnings: ['Brave is running again'] };
      expect(toRecordingUpdateView(update, [])).toMatchObject({
        warnings: ['Brave is running again'],
      });
    });
  });

  describe('toLiveRecordingView', () => {
    it('retains the selected-certificate caution when renewal replaces warnings', () => {
      const fake = fakeLive();
      const view = toLiveRecordingView(
        fake.live,
        hooksFor(() => []),
        {
          initial: ['stale browser warning'],
          retained: ['selected certificate caution'],
        },
      );
      const seen: RecordingUpdateView[] = [];
      view.subscribe((update) => seen.push(update));
      fake.emit({ ...open, warnings: ['renewed browser warning'] });

      expect(seen[0]?.warnings).toEqual([
        'renewed browser warning',
        'selected certificate caution',
      ]);
    });

    it('resolves stop with the origins the save stored', async () => {
      const { view } = viewWith(() => ['https://c.test']);
      await expect(view.stop()).resolves.toEqual({
        certificateRequests: ['https://c.test'],
      });
    });

    it('resolves stop with none when nothing was stored', async () => {
      const { view } = viewWith(() => []);
      await expect(view.stop()).resolves.toEqual({ certificateRequests: [] });
    });

    it('rejects stop with the save failure and reads no origins', async () => {
      let isRead = false;
      const { view } = viewWith(
        () => {
          isRead = true;
          return ['https://c.test'];
        },
        () => Promise.reject(new Error('disk full')),
      );
      await expect(view.stop()).rejects.toThrow('disk full');
      expect(isRead).toBe(false);
    });

    it('puts the stored origins on the closing update only', () => {
      const { fake, view } = viewWith(() => ['https://c.test']);
      const seen: RecordingUpdateView[] = [];
      view.subscribe((update) => seen.push(update));
      fake.emit(open);
      fake.emit(closed);
      expect(seen.map((update) => update.certificateRequests)).toEqual([
        [],
        ['https://c.test'],
      ]);
    });

    it('keeps the same dialog view across unrelated recording updates', () => {
      const { fake, view } = viewWith(() => []);
      const seen: RecordingUpdateView[] = [];
      const pendingDialog = {
        kind: 'dialog-opened' as const,
        receivedAt: 100,
        pageId: 'page1' as const,
        dialogType: 'prompt' as const,
        message: 'Name?',
        ordinal: 1,
        defaultValue: 'default',
      };
      view.subscribe((update) => seen.push(update));
      fake.emit({ ...open, pendingDialog });
      fake.emit({ ...open, pendingDialog, hasCrashedPage: true });

      expect(seen).toHaveLength(2);
      const firstDialog = seen[0]?.pendingDialog;
      expect(firstDialog).toMatchObject({
        dialogType: 'prompt',
        message: 'Name?',
        defaultValue: 'default',
      });
      expect(firstDialog).not.toBeNull();
      expect(seen[1]?.pendingDialog).toBe(firstDialog);
    });

    it('passes pause, resume and restart to the live recording', async () => {
      const calls: Calls = { restarts: 0, pauses: 0, resumes: 0 };
      const { live } = fakeLive(calls);
      const view = toLiveRecordingView(
        live,
        hooksFor(() => []),
        { initial: [] },
      );
      view.pause();
      view.pause();
      await view.resume();
      await view.restart();
      expect(calls).toEqual({ restarts: 1, pauses: 2, resumes: 1 });
    });

    it('words a failed restart with the launch hint and keeps the cause', async () => {
      const failure = new Error('profile is locked');
      const { live } = fakeLive(undefined, () => Promise.reject(failure));
      const view = toLiveRecordingView(
        live,
        {
          ...hooksFor(() => []),
          explainLaunchFailure: (message) => `${message}\nclose the browser`,
        },
        { initial: [] },
      );
      await expect(view.restart()).rejects.toMatchObject({
        message: 'profile is locked\nclose the browser',
        cause: failure,
      });
    });

    it('rejects a failed restart with the original error by default', async () => {
      const failure = new TypeError('profile is locked');
      const { live } = fakeLive(undefined, () => Promise.reject(failure));
      const view = toLiveRecordingView(
        live,
        hooksFor(() => []),
        { initial: [] },
      );
      await expect(view.restart()).rejects.toBe(failure);
    });

    it('closes with no origins when the final save failed', () => {
      const { fake, view } = viewWith(() => []);
      const seen: RecordingUpdateView[] = [];
      view.subscribe((update) => seen.push(update));
      fake.emit(closed);
      expect(seen[0]?.certificateRequests).toEqual([]);
    });
  });
});
