import { describe, expect, it } from 'vitest';

import {
  loadPointerPrelude,
  seededRandom,
} from '../../support/load-input-preludes.ts';
import type { Box, FakePage } from '../../support/load-input-preludes.ts';

const { createPointing } = loadPointerPrelude();

const BUTTON: Box = { x: 900, y: 400, width: 120, height: 40 };
const VIEWPORT = { clientWidth: 1280, clientHeight: 720 };

function pointingOn() {
  return createPointing({
    context: {
      newCDPSession: () =>
        Promise.resolve({
          send: () => Promise.resolve({ cssLayoutViewport: VIEWPORT }),
          detach: () => Promise.resolve(),
        }),
    },
    sleep: () => Promise.resolve(),
    now: () => 0,
    guard: <T>(promise: Promise<T>) => promise,
    isFailed: () => false,
  });
}

function leadWith(page: FakePage, signal: { isStopped: boolean }) {
  const locator = {
    page: () => page,
    boundingBox: () => Promise.resolve(BUTTON),
  };
  return pointingOn().lead(locator, {
    random: seededRandom(5),
    deadline: null,
    canOvershoot: false,
    trial: null,
    signal,
  });
}

describe('src/script-generation/domain/pointer-prelude.ts', () => {
  describe('a lead whose step moved on', () => {
    it('sends no more moves when a stuck move returns late', async () => {
      const signal = { isStopped: false };
      let release: () => void = () => undefined;
      let moves = 0;
      const page: FakePage = {
        mouse: {
          move: () => {
            moves += 1;
            return moves === 1
              ? new Promise<void>((resolve) => {
                  release = resolve;
                })
              : Promise.resolve();
          },
        },
      };
      const run = leadWith(page, signal);
      await new Promise((resolve) => setTimeout(resolve, 20));
      signal.isStopped = true;
      release();
      await run.catch(() => undefined);

      expect(moves).toBe(1);
    });

    it('sends every move while the lead is still wanted', async () => {
      let moves = 0;
      const page: FakePage = {
        mouse: {
          move: () => {
            moves += 1;
            return Promise.resolve();
          },
        },
      };

      await leadWith(page, { isStopped: false });

      expect(moves).toBeGreaterThan(1);
    });
  });
});
