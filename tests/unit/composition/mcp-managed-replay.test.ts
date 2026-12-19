import { describe, expect, it } from 'vitest';

import {
  RECORDING,
  SECRET,
  SIGNAL,
  fakeLaunch,
  guardedWorkflowRecording,
  tools,
} from '../../support/mcp-recorder-tools-fixtures.ts';

describe('src/composition/mcp-managed-replay.ts', () => {
  describe('managed replay sessions', () => {
    it('clones through the library and returns no event contents', async () => {
      const source = RECORDING;
      const original = JSON.stringify(source);
      const { tools: created } = tools({
        clone: (_slug, name) =>
          Promise.resolve({ ...RECORDING, slug: 'cita-huella-auto', name }),
      });

      const clone = await created.cloneRecording(
        'checkout-flow',
        'Cita Huella auto',
      );

      expect(clone).toEqual({
        slug: 'cita-huella-auto',
        name: 'Cita Huella auto',
        stepCount: 4,
      });
      expect(JSON.stringify(source)).toBe(original);
      expect(JSON.stringify(clone)).not.toContain(SECRET);
    });

    it('rejects a recording without guarded repeats before launching', async () => {
      const { tools: created, launches } = tools();

      await expect(
        created.startManagedReplay('checkout-flow', {
          maxRepeatBodies: 15,
          minimumIntervalMs: 60_000,
          inputs: {},
          signal: SIGNAL,
        }),
      ).rejects.toThrow(/at least one guarded repeat/u);

      expect(launches).toEqual([]);
    });

    it('starts visibly, pauses on a match, and releases only after cancel', async () => {
      const live = fakeLaunch(null, { isReleasedByHand: true });
      const { tools: created, launches } = tools({
        load: () => Promise.resolve(guardedWorkflowRecording()),
        launch: () => Promise.resolve(live.launched),
      });

      const started = await created.startManagedReplay('checkout-flow', {
        maxRepeatBodies: 12,
        minimumIntervalMs: 90_000,
        inputs: {},
        signal: SIGNAL,
      });
      expect(launches[0]).toMatchObject({
        isHeadless: false,
        timing: { kind: 'human' },
        managedRepeat: {
          maxRepeatBodies: 12,
          minimumRepeatIntervalMs: 90_000,
        },
      });
      expect(JSON.stringify(started)).not.toContain(SECRET);
      expect(started.status).toBe('running');

      live.finish({ pausedStep: 2 });
      await expect(
        created.getManagedReplayStatus(started.sessionId),
      ).resolves.toMatchObject({ status: 'paused', pausedStep: 2 });
      await expect(
        created.continueManagedReplay(started.sessionId),
      ).resolves.toMatchObject({ status: 'running', pausedStep: null });

      const cancelled = created.cancelManagedReplay(started.sessionId);
      expect(live.cancels).toEqual([1]);
      live.release();
      await expect(cancelled).resolves.toMatchObject({ status: 'cancelled' });
    });

    it('allows only one managed replay session at a time', async () => {
      const live = fakeLaunch();
      const { tools: created, launches } = tools({
        load: () => Promise.resolve(guardedWorkflowRecording()),
        launch: () => Promise.resolve(live.launched),
      });
      const request = {
        maxRepeatBodies: 15,
        minimumIntervalMs: 60_000,
        inputs: {},
        signal: SIGNAL,
      } as const;

      const first = await created.startManagedReplay('checkout-flow', request);
      await expect(
        created.startManagedReplay('checkout-flow', request),
      ).rejects.toThrow(/already running/u);
      expect(launches).toHaveLength(1);
      await created.cancelManagedReplay(first.sessionId);
    });

    it('rejects a normal replay while a managed session is active', async () => {
      const live = fakeLaunch();
      const { tools: created, launches } = tools({
        load: () => Promise.resolve(guardedWorkflowRecording()),
        launch: () => Promise.resolve(live.launched),
      });
      const started = await created.startManagedReplay('checkout-flow', {
        maxRepeatBodies: 15,
        minimumIntervalMs: 60_000,
        inputs: {},
        signal: SIGNAL,
      });

      await expect(
        created.replay('checkout-flow', {
          isHeadless: false,
          timing: 'human',
          inputs: {},
          signal: SIGNAL,
        }),
      ).rejects.toThrow(/already running/u);

      expect(launches).toHaveLength(1);
      await created.cancelManagedReplay(started.sessionId);
    });

    it('rejects a managed replay while a normal replay is active', async () => {
      const live = fakeLaunch();
      let markLaunched: () => void = () => undefined;
      const didLaunch = new Promise<void>((resolve) => {
        markLaunched = resolve;
      });
      const { tools: created, launches } = tools({
        load: () => Promise.resolve(guardedWorkflowRecording()),
        launch: () => {
          markLaunched();
          return Promise.resolve(live.launched);
        },
      });
      const replay = created.replay('checkout-flow', {
        isHeadless: false,
        timing: 'human',
        inputs: {},
        signal: SIGNAL,
      });
      await didLaunch;

      await expect(
        created.startManagedReplay('checkout-flow', {
          maxRepeatBodies: 15,
          minimumIntervalMs: 60_000,
          inputs: {},
          signal: SIGNAL,
        }),
      ).rejects.toThrow(/already running/u);

      expect(launches).toHaveLength(1);
      live.finish({ status: 'succeeded' });
      await replay;
    });

    it('cancels the active session during service disposal', async () => {
      const live = fakeLaunch();
      const { tools: created } = tools({
        load: () => Promise.resolve(guardedWorkflowRecording()),
        launch: () => Promise.resolve(live.launched),
      });
      const started = await created.startManagedReplay('checkout-flow', {
        maxRepeatBodies: 15,
        minimumIntervalMs: 60_000,
        inputs: {},
        signal: SIGNAL,
      });

      await created.dispose();

      expect(live.cancels).toEqual([1]);
      await expect(
        created.getManagedReplayStatus(started.sessionId),
      ).resolves.toMatchObject({ status: 'cancelled' });
    });
  });
});
