import { describe, expect, it } from 'vitest';

import {
  failureSignal,
  never,
  outcomeOf,
  untilWaiting,
} from '../../support/failure-signal.ts';
import {
  loadPointerPrelude,
  seededRandom,
} from '../../support/load-input-preludes.ts';
import type { Box, FakePage } from '../../support/load-input-preludes.ts';

const { createPointing } = loadPointerPrelude();

const BLOCK = new Error('Blocked by probe');
const BUTTON: Box = { x: 900, y: 400, width: 120, height: 40 };
const VIEWPORT = { clientWidth: 1280, clientHeight: 720 };

interface Hanging {
  readonly isSleepHanging?: boolean;
  readonly moveCall?: () => Promise<void>;
  readonly boxCall?: () => Promise<Box | null>;
  readonly metricsCall?: () => Promise<unknown>;
}

function pointingWith(hanging: Hanging) {
  const signal = failureSignal();
  const page: FakePage = {
    mouse: { move: hanging.moveCall ?? (() => Promise.resolve()) },
  };
  const pointing = createPointing({
    context: {
      newCDPSession: () =>
        Promise.resolve({
          send:
            hanging.metricsCall ??
            (() => Promise.resolve({ cssLayoutViewport: VIEWPORT })),
          detach: () => Promise.resolve(),
        }),
    },
    sleep: hanging.isSleepHanging === true ? never : () => Promise.resolve(),
    now: () => 0,
    guard: signal.guard,
    isFailed: signal.isFailed,
  });
  const locator = {
    page: () => page,
    boundingBox: hanging.boxCall ?? (() => Promise.resolve(BUTTON)),
  };
  const run = pointing.lead(locator, {
    random: seededRandom(5),
    deadline: null,
    canOvershoot: false,
    trial: null,
  });
  return { signal, run };
}

async function outcomeAfterBlock(hanging: Hanging): Promise<unknown> {
  const { signal, run } = pointingWith(hanging);
  await untilWaiting();
  signal.fail(BLOCK);
  return outcomeOf(run);
}

describe('src/script-generation/domain/pointer-prelude.ts', () => {
  describe('a failure of the replay during the approach', () => {
    it('ends the wait between two moves at once', async () => {
      expect(await outcomeAfterBlock({ isSleepHanging: true })).toBe(BLOCK);
    });

    it('ends a mouse move that is still running at once', async () => {
      expect(await outcomeAfterBlock({ moveCall: never })).toBe(BLOCK);
    });

    it('ends the measure of the box at once', async () => {
      expect(await outcomeAfterBlock({ boxCall: never })).toBe(BLOCK);
    });

    it('ends the read of the visible area at once', async () => {
      expect(await outcomeAfterBlock({ metricsCall: never })).toBe(BLOCK);
    });
  });
});
