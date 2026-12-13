import { describe, expect, it } from 'vitest';

import {
  toLiveReplayView,
  toReplayView,
} from '../../../src/composition/replay-views.ts';
import type { LiveReplay } from '../../../src/replay/application/replay-runner.ts';
import {
  applyExit,
  applyMessage,
  createReplayProgress,
} from '../../../src/replay/domain/replay-progress.ts';

const FOLDER = '/library/demo/runs/2026-03-05T14-07-09-123Z';

describe('src/composition/replay-views.ts', () => {
  it('carries the run folder into the view of any snapshot', () => {
    const running = createReplayProgress([0, 100]);
    const failed = applyExit(
      applyMessage(running, { kind: 'error', index: 0, message: 'boom' }),
      1,
      false,
    );
    expect(toReplayView(running, FOLDER).runDirectory).toBe(FOLDER);
    expect(toReplayView(failed, FOLDER)).toMatchObject({
      status: 'failed',
      errorMessage: 'boom',
      runDirectory: FOLDER,
    });
  });

  it('shows the dialog the script waits for, with its id', () => {
    const asked = applyMessage(createReplayProgress([0]), {
      kind: 'dialog',
      id: 5,
      dialogType: 'prompt',
      message: 'Name?',
      defaultValue: 'Ana',
    });
    expect(toReplayView(asked, null).pendingDialog).toStrictEqual({
      id: 5,
      dialogType: 'prompt',
      message: 'Name?',
      defaultValue: 'Ana',
    });
    expect(
      toReplayView(createReplayProgress([0]), null).pendingDialog,
    ).toBeNull();
  });

  it('answers through the live replay', () => {
    const answers: unknown[] = [];
    const live: LiveReplay = {
      isSpawned: true,
      snapshot: () => createReplayProgress([0]),
      subscribe: () => () => undefined,
      cancel: () => Promise.resolve(),
      resume: () => false,
      answerDialog: (answer) => answers.push(answer),
      finished: Promise.resolve(createReplayProgress([0])),
    };
    toLiveReplayView(live, [], null).answerDialog({
      dialogId: 5,
      action: 'accept',
      promptText: 'x',
    });
    expect(answers).toStrictEqual([
      { dialogId: 5, action: 'accept', promptText: 'x' },
    ]);
  });

  it('has no folder when the run has none', () => {
    expect(
      toReplayView(createReplayProgress([0]), null).runDirectory,
    ).toBeNull();
  });

  it('puts the folder on every update and on the final view of a live replay', async () => {
    const listeners: ((
      progress: ReturnType<typeof createReplayProgress>,
    ) => void)[] = [];
    const final = applyExit(createReplayProgress([0]), 0, false);
    const live: LiveReplay = {
      isSpawned: true,
      snapshot: () => final,
      subscribe: (listener) => {
        listeners.push(listener);
        return () => undefined;
      },
      cancel: () => Promise.resolve(),
      resume: () => false,
      answerDialog: () => undefined,
      finished: Promise.resolve(final),
    };
    const view = toLiveReplayView(live, ['note'], FOLDER);
    const seen: (string | null)[] = [];
    view.subscribe((update) => seen.push(update.runDirectory));
    listeners[0]?.(createReplayProgress([0]));
    expect(seen).toStrictEqual([FOLDER]);
    expect(view.warnings).toStrictEqual(['note']);
    expect((await view.finished).runDirectory).toBe(FOLDER);
  });
});
