import { describe, expect, it } from 'vitest';

import {
  loadTimingPrelude,
  recordingSleep,
} from '../../support/load-timing-prelude.ts';

const { createTiming, readDelayRange, readSeed, deriveSeed } =
  loadTimingPrelude();
const HUMAN = {
  BROWSER_RECORDER_TIMING: 'human',
  BROWSER_RECORDER_HUMAN_DELAY: '250-900',
  BROWSER_RECORDER_SEED: '7',
};
const ACTION = { isFollowUp: false };

async function stepWaits(
  env: Record<string, string>,
  steps: number,
): Promise<number[]> {
  const { sleep, waits } = recordingSleep();
  const timing = createTiming(env, sleep);
  for (let step = 0; step < steps; step += 1) {
    await timing.beforeStep(ACTION);
  }
  return waits;
}

describe('src/script-generation/domain/timing-prelude.ts', () => {
  it('treats an unknown mode as recorded', () => {
    expect(
      createTiming({ BROWSER_RECORDER_TIMING: 'banana' }, () =>
        Promise.resolve(),
      ).isHuman,
    ).toBe(false);
    expect(createTiming({}, () => Promise.resolve()).isHuman).toBe(false);
    expect(
      createTiming({ BROWSER_RECORDER_TIMING: 'human' }, () =>
        Promise.resolve(),
      ).isHuman,
    ).toBe(true);
  });

  it('never waits in recorded mode', async () => {
    const waits = await stepWaits({ BROWSER_RECORDER_TIMING: 'recorded' }, 4);
    expect(waits).toStrictEqual([]);
  });

  it('does not wait before the first step and waits between the others', async () => {
    const waits = await stepWaits(HUMAN, 4);
    expect(waits).toHaveLength(3);
  });

  it('keeps every inter-step wait inside the range', async () => {
    const waits = await stepWaits(HUMAN, 200);
    expect(waits).toHaveLength(199);
    expect(Math.min(...waits)).toBeGreaterThanOrEqual(250);
    expect(Math.max(...waits)).toBeLessThanOrEqual(900);
    expect(new Set(waits).size).toBeGreaterThan(50);
  });

  it('uses the exact value when the range is a single point', async () => {
    const waits = await stepWaits(
      { ...HUMAN, BROWSER_RECORDER_HUMAN_DELAY: '100-100' },
      5,
    );
    expect(waits).toStrictEqual([100, 100, 100, 100]);
  });

  it('never waits before a follow-up step', async () => {
    const { sleep, waits } = recordingSleep();
    const timing = createTiming(HUMAN, sleep);
    await timing.beforeStep(ACTION);
    await timing.beforeStep({ isFollowUp: true });
    expect(waits).toStrictEqual([]);
    await timing.beforeStep(ACTION);
    expect(waits).toHaveLength(1);
  });

  it('lets a leading follow-up pass without using up the first action', async () => {
    const { sleep, waits } = recordingSleep();
    const timing = createTiming(HUMAN, sleep);
    await timing.beforeStep({ isFollowUp: true });
    await timing.beforeStep(ACTION);
    expect(waits).toStrictEqual([]);
    await timing.beforeStep(ACTION);
    expect(waits).toHaveLength(1);
  });

  it('computes the same sequence for the same seed and another for a different one', async () => {
    const first = await stepWaits(HUMAN, 12);
    const second = await stepWaits(HUMAN, 12);
    const other = await stepWaits({ ...HUMAN, BROWSER_RECORDER_SEED: '8' }, 12);
    expect(second).toStrictEqual(first);
    expect(other).not.toStrictEqual(first);
  });

  it('keeps the seed-7 inter-step waits byte-identical to the ones before input simulation', async () => {
    expect(await stepWaits(HUMAN, 6)).toStrictEqual([257, 290, 885, 705, 589]);
  });

  it('keeps the waits after a human fill identical by advancing one draw per code point', async () => {
    const { sleep, waits } = recordingSleep();
    const timing = createTiming(HUMAN, sleep);
    await timing.beforeStep(ACTION);
    timing.advanceLegacyKeyDraws(4);
    await timing.beforeStep(ACTION);
    await timing.beforeStep(ACTION);
    await timing.beforeStep(ACTION);
    expect(waits).toStrictEqual([589, 513, 553]);
  });

  it('advances nothing for an empty fill and nothing in recorded mode', async () => {
    const { sleep, waits } = recordingSleep();
    const timing = createTiming(HUMAN, sleep);
    await timing.beforeStep(ACTION);
    timing.advanceLegacyKeyDraws(0);
    await timing.beforeStep(ACTION);
    await timing.beforeStep(ACTION);
    expect(waits).toStrictEqual([257, 290]);
    const recorded = createTiming(
      { ...HUMAN, BROWSER_RECORDER_TIMING: 'recorded' },
      sleep,
    );
    recorded.advanceLegacyKeyDraws(3);
    expect(recorded.inputRandom(0, 'TYPING')()).toBe(
      createTiming(
        { ...HUMAN, BROWSER_RECORDER_TIMING: 'recorded' },
        sleep,
      ).inputRandom(0, 'TYPING')(),
    );
  });

  describe('input streams', () => {
    const sequence = (random: () => number, count = 8): number[] =>
      Array.from({ length: count }, () => random());
    const timingFor = (seed: string) =>
      createTiming({ ...HUMAN, BROWSER_RECORDER_SEED: seed }, () =>
        Promise.resolve(),
      );

    it('derives a seed with the murmur3 finalizer of seed xor a golden-ratio multiple of the key', () => {
      expect(deriveSeed(0, 0)).toBe(2_462_723_854);
      expect(deriveSeed(7, 0)).toBe(1_478_832_577);
      expect(deriveSeed(7, 1)).toBe(746_935_934);
      expect(deriveSeed(8, 0)).toBe(301_794_027);
    });

    it('gives the same values for the same seed, ordinal and purpose', () => {
      const first = sequence(timingFor('7').inputRandom(3, 'TYPING'));
      const second = sequence(timingFor('7').inputRandom(3, 'TYPING'));
      expect(second).toStrictEqual(first);
      expect(new Set(first).size).toBe(first.length);
      for (const value of first) {
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThan(1);
      }
    });

    it('differs by seed, by ordinal and by purpose', () => {
      const base = sequence(timingFor('7').inputRandom(0, 'APPROACH'));
      expect(
        sequence(timingFor('8').inputRandom(0, 'APPROACH')),
      ).not.toStrictEqual(base);
      expect(
        sequence(timingFor('7').inputRandom(1, 'APPROACH')),
      ).not.toStrictEqual(base);
      for (const purpose of ['TYPING', 'WHEEL', 'CARRY']) {
        expect(
          sequence(timingFor('7').inputRandom(0, purpose)),
        ).not.toStrictEqual(base);
      }
    });

    it('leaves a stream untouched by draws from another one or from the step stream', async () => {
      const timing = timingFor('7');
      const untouched = sequence(timingFor('7').inputRandom(1, 'TYPING'));
      sequence(timing.inputRandom(0, 'TYPING'), 50);
      await timing.beforeStep(ACTION);
      await timing.beforeStep(ACTION);
      expect(sequence(timing.inputRandom(1, 'TYPING'))).toStrictEqual(
        untouched,
      );
    });
  });

  it.each([
    ['250-900', { minMs: 250, maxMs: 900 }],
    ['0-60000', { minMs: 0, maxMs: 60_000 }],
    ['5-5', { minMs: 5, maxMs: 5 }],
  ])('reads the range %s', (text, expected) => {
    expect(readDelayRange(text)).toStrictEqual(expected);
  });

  it.each([
    undefined,
    '',
    'abc',
    '900-250',
    '0-60001',
    '1.5-3',
    '-5-10',
    '500',
  ])('falls back to the default range for %j', (text) => {
    expect(readDelayRange(text)).toStrictEqual({ minMs: 250, maxMs: 900 });
  });

  it('reads a seed of up to ten digits as an unsigned 32-bit number', () => {
    expect(readSeed('7')).toBe(7);
    expect(readSeed('4294967295')).toBe(4_294_967_295);
    expect(readSeed('4294967297')).toBe(1);
  });

  it.each([undefined, '', 'x', '-1', '1.5', '12345678901'])(
    'draws a random seed instead of trusting %j',
    (text) => {
      const seed = readSeed(text);
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThanOrEqual(4_294_967_295);
    },
  );
});
