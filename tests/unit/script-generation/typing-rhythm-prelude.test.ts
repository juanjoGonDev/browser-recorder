import { describe, expect, it } from 'vitest';

import {
  countingRandom,
  loadTypingRhythmPrelude,
  seededRandom,
} from '../../support/load-input-preludes.ts';
import type { TypingPlan } from '../../support/load-input-preludes.ts';

const { planTyping, fitTyping, constants } = loadTypingRhythmPrelude();

const SEEDS = Array.from({ length: 300 }, (_, seed) => seed + 1);
const PER_KEY_DRAWS = 5;
const FIRST_KEY_DRAWS = 1;
const SENTENCE = 'aaaa bbbb.cccc dddd';

function plan(value: string, seed = 7): TypingPlan {
  return planTyping(value, seededRandom(seed));
}

const median = (values: readonly number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)] ?? 0;
};

/** The gap before each key that follows `after`, and before letters. */
function gapsAfter(
  typed: TypingPlan,
  after: (key: string) => boolean,
): number[] {
  return typed.keys
    .filter((_, index) => index > 0 && after(typed.keys[index - 1]?.key ?? ''))
    .map((key) => key.gapMs);
}

describe('src/script-generation/domain/typing-rhythm-prelude.ts', () => {
  describe('the plan', () => {
    it('has one key per code point, an astral character included', () => {
      expect(plan('a"b\n€').keys.map((key) => key.key)).toStrictEqual([
        'a',
        '"',
        'b',
        '\n',
        '€',
      ]);
      expect(plan('x😀').keys.map((key) => key.key)).toStrictEqual(['x', '😀']);
    });

    it('is empty for an empty value, and then lasts no time', () => {
      expect(plan('')).toStrictEqual({ keys: [], totalMs: 0 });
    });

    it('adds up the gap, hold and overhead of every key', () => {
      const typed = plan(SENTENCE);
      const overhead = constants.KEY_OVERHEAD_MS;
      const sum = typed.keys.reduce(
        (total, key) => total + key.gapMs + key.holdMs + overhead,
        0,
      );
      expect(typed.totalMs).toBeCloseTo(sum, 6);
    });

    it('draws a fixed number of values per key, whatever the characters', () => {
      for (const value of [
        'hola mundo',
        'a.b,c;d',
        'aaaaaaaaaa',
        '€€ €€ €€ €',
      ]) {
        const counted = countingRandom(seededRandom(5));
        planTyping(value, counted.random);
        expect(counted.draws()).toBe(
          FIRST_KEY_DRAWS + PER_KEY_DRAWS * Array.from(value).length,
        );
      }
    });

    it('is the same for the same values and differs for another seed', () => {
      expect(plan(SENTENCE, 3)).toStrictEqual(plan(SENTENCE, 3));
      expect(plan(SENTENCE, 3)).not.toStrictEqual(plan(SENTENCE, 4));
    });
  });

  describe('the rhythm', () => {
    it('keeps every hold, first delay and later gap inside its bounds', () => {
      const speedup = constants.BURST_SPEEDUP;
      for (const seed of SEEDS) {
        const typed = plan(SENTENCE, seed);
        for (const key of typed.keys) {
          expect(key.holdMs).toBeGreaterThanOrEqual(constants.KEY_HOLD_MIN_MS);
          expect(key.holdMs).toBeLessThanOrEqual(constants.KEY_HOLD_MAX_MS);
        }
        expect(typed.keys[0]?.gapMs).toBeGreaterThanOrEqual(
          constants.FIRST_KEY_DELAY_MIN_MS,
        );
        expect(typed.keys[0]?.gapMs).toBeLessThanOrEqual(
          constants.FIRST_KEY_DELAY_MAX_MS,
        );
        for (const key of typed.keys.slice(1)) {
          expect(key.gapMs).toBeGreaterThanOrEqual(
            constants.KEY_MIN_MS * speedup - 1e-9,
          );
        }
      }
    });

    it('pauses longer after a space than after a letter, in most plans and on average', () => {
      const isSpace = (key: string): boolean => key === ' ';
      const isLetter = (key: string): boolean => /[a-z]/u.test(key);
      let longer = 0;
      let afterSpace = 0;
      let afterLetter = 0;
      for (const seed of SEEDS) {
        const typed = plan(SENTENCE, seed);
        const spaceGaps = gapsAfter(typed, isSpace);
        const letterGaps = gapsAfter(typed, isLetter);
        expect(spaceGaps).toHaveLength(2);
        for (const gap of spaceGaps) {
          if (gap > median(letterGaps)) longer += 1;
          afterSpace += gap;
        }
        afterLetter += median(letterGaps);
      }
      expect(longer / (SEEDS.length * 2)).toBeGreaterThan(0.8);
      expect(afterSpace / (SEEDS.length * 2)).toBeGreaterThan(
        afterLetter / SEEDS.length + 30,
      );
    });

    it('pauses even longer after punctuation than after a space', () => {
      const isPunctuation = (key: string): boolean => key === '.';
      const isSpace = (key: string): boolean => key === ' ';
      let punctuation = 0;
      let space = 0;
      let longer = 0;
      for (const seed of SEEDS) {
        const typed = plan(SENTENCE, seed);
        const afterDot = gapsAfter(typed, isPunctuation)[0] ?? 0;
        const afterSpace = gapsAfter(typed, isSpace)[0] ?? 0;
        punctuation += afterDot;
        space += afterSpace;
        if (afterDot > median(gapsAfter(typed, (key) => /[a-z]/u.test(key))))
          longer += 1;
      }
      expect(punctuation).toBeGreaterThan(space);
      expect(longer / SEEDS.length).toBeGreaterThan(0.9);
    });

    it('types in bursts: a few long breaks among many short gaps', () => {
      const typed = plan('a'.repeat(80));
      const breakMs = constants.BURST_BREAK_MIN_MS;
      const gaps = typed.keys.slice(1).map((key) => key.gapMs);
      const breaks = gaps.filter(
        (gap) => gap >= breakMs + constants.KEY_MIN_MS * 0.75,
      );
      expect(breaks.length).toBeGreaterThanOrEqual(
        80 / constants.BURST_KEYS_MAX - 3,
      );
      expect(breaks.length).toBeLessThan(gaps.length / 2);
    });

    it('is skewed: the mean gap is above the median gap', () => {
      const gaps = plan('a'.repeat(400))
        .keys.slice(1)
        .map((key) => key.gapMs);
      const mean = gaps.reduce((total, gap) => total + gap, 0) / gaps.length;
      expect(mean).toBeGreaterThan(median(gaps));
    });
  });

  describe('fitting a window', () => {
    const natural = plan('hola mundo, que tal');

    it('keeps the natural plan without a window or with a long one', () => {
      expect(fitTyping(natural, null)).toStrictEqual(natural);
      expect(fitTyping(natural, natural.totalMs + 1)).toStrictEqual(natural);
    });

    // The per-key overhead is time the call takes besides the hold: it does not
    // shrink with the rhythm, so only gaps and holds are compressed.
    const overheadMs = natural.keys.length * constants.KEY_OVERHEAD_MS;
    const rhythmMs = natural.totalMs - overheadMs;

    it('compresses every gap and hold in proportion to fit a shorter window', () => {
      const window = natural.totalMs / 2;
      const factor = (window - overheadMs) / rhythmMs;
      const fitted = fitTyping(natural, window);
      expect(fitted?.totalMs).toBeCloseTo(window, 6);
      expect(fitted?.keys.map((key) => key.key)).toStrictEqual(
        natural.keys.map((key) => key.key),
      );
      natural.keys.forEach((key, index) => {
        expect(fitted?.keys[index]?.gapMs).toBeCloseTo(key.gapMs * factor, 6);
        expect(fitted?.keys[index]?.holdMs).toBeCloseTo(key.holdMs * factor, 6);
      });
    });

    it('schedules every key, overhead included, inside the window it was fitted to', () => {
      const window = natural.totalMs / 3;
      const fitted = fitTyping(natural, window);

      const scheduledMs = (fitted?.keys ?? []).reduce(
        (total, key) =>
          total + key.gapMs + key.holdMs + constants.KEY_OVERHEAD_MS,
        0,
      );

      expect(scheduledMs).toBeCloseTo(window, 6);
    });

    it('gives nothing when a key would get less than the floor besides its overhead', () => {
      const count = natural.keys.length;
      const needed = overheadMs + count * constants.KEY_FLOOR_MS;
      expect(fitTyping(natural, needed - 1)).toBeNull();
      expect(fitTyping(natural, needed)).not.toBeNull();
      expect(fitTyping(natural, overheadMs)).toBeNull();
      expect(fitTyping(natural, 0)).toBeNull();
      expect(fitTyping(natural, -10)).toBeNull();
    });

    it('has nothing to fit for an empty value', () => {
      expect(fitTyping(plan(''), 0)).toStrictEqual({ keys: [], totalMs: 0 });
    });
  });
});
