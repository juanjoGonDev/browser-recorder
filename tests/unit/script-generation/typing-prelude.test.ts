import { describe, expect, it } from 'vitest';

import {
  loadTypingPrelude,
  seededRandom,
  virtualTime,
} from '../../support/load-input-preludes.ts';
import type {
  Point,
  TypingLocator,
  TypingPlan,
} from '../../support/load-input-preludes.ts';

const { createTyping, planTyping } = loadTypingPrelude();

const CLICK_POSITION: Point = { x: 12, y: 7 };
const KEY_TIMEOUT_MS = 1000;
const BOX_TIMEOUT_MS = 1000;
const FAR_DEADLINE_MS = 60_000;

const CLOSED = new Error('Target page, context or browser has been closed');

interface Rig {
  readonly typing: ReturnType<typeof createTyping>;
  readonly log: string[];
  readonly clock: ReturnType<typeof virtualTime>;
  readonly pressTimes: number[];
  readonly clicks: object[];
  readonly holds: number[];
  readonly timeouts: { call: string; ms: number; at: number }[];
  readonly leads: { deadline: number | null; canOvershoot: boolean }[];
  field(options?: FieldOptions): TypingLocator & { text(): string };
  lead(
    locator: TypingLocator,
    value: string,
    options?: { deadline?: number | null; isFocused?: boolean },
  ): Promise<TypingPlan>;
}

interface FieldOptions {
  readonly text?: string;
  readonly failsOnKey?: number;
  readonly isUnreadable?: boolean;
  readonly isMismatching?: boolean;
  readonly shouldFailClick?: boolean;
  readonly isMissing?: boolean;
  /** An input of one line: a line break would submit its form. */
  readonly isSingleLine?: boolean;
  readonly isCountFailing?: boolean;
  /** A key call takes its hold, as the real one does. */
  readonly isPressTimed?: boolean;
  /** The page removes the field (or leaves the page) once this many keys went in. */
  readonly vanishesAfterKeys?: number;
  /** The page or popup closes itself once this many keys went in. */
  readonly closesAfterKeys?: number;
  /** The key call that closes the page fails, as the real one does. */
  readonly isClosingKeyFailing?: boolean;
}

function rig(position: Point | null = CLICK_POSITION): Rig {
  const clock = virtualTime();
  const log: string[] = [];
  const pressTimes: number[] = [];
  const clicks: object[] = [];
  const holds: number[] = [];
  const timeouts: { call: string; ms: number; at: number }[] = [];
  const leads: { deadline: number | null; canOvershoot: boolean }[] = [];
  const typing = createTyping({
    pointing: {
      lead: (_locator, options) => {
        log.push('lead');
        leads.push({
          deadline: options.deadline,
          canOvershoot: options.canOvershoot,
        });
        return Promise.resolve({ position });
      },
    },
    sleep: clock.sleep,
    now: clock.now,
    guard: (promise) => promise,
    isFailed: () => false,
  });
  // A field that is not in the page: a call waits for its whole timeout.
  const gone = (
    call: string,
    callOptions: { readonly timeout: number } | undefined,
  ): Promise<never> => {
    const ms = callOptions?.timeout ?? Number.NaN;
    timeouts.push({ call, ms, at: clock.now() });
    return clock.sleep(ms).then(() => Promise.reject(new Error('not found')));
  };
  return {
    typing,
    log,
    clock,
    pressTimes,
    clicks,
    holds,
    timeouts,
    leads,
    field(options = {}) {
      let text = options.text ?? '';
      let typed = 0;
      const isGone = (): boolean =>
        options.isMissing === true ||
        typed >= (options.vanishesAfterKeys ?? Infinity);
      const isClosed = (): boolean =>
        typed >= (options.closesAfterKeys ?? Infinity);
      return {
        text: () => text,
        count: () => {
          log.push('count');
          if (isClosed()) return Promise.reject(CLOSED);
          return Promise.resolve(isGone() ? 0 : 1);
        },
        page: () => ({
          locator: (selector) => selector,
          isClosed,
        }),
        and: () => ({
          count: () => {
            log.push('lines');
            if (options.isCountFailing === true)
              return Promise.reject(new Error('detached'));
            return Promise.resolve(options.isSingleLine === true ? 0 : 1);
          },
        }),
        click: (clickOptions) => {
          log.push(clickOptions['trial'] === true ? 'trial' : 'click');
          clicks.push(clickOptions);
          if (options.shouldFailClick === true)
            return Promise.reject(new Error('covered'));
          return Promise.resolve();
        },
        inputValue: (readOptions) => {
          log.push('read');
          if (isClosed()) return Promise.reject(CLOSED);
          if (isGone()) return gone('read', readOptions);
          if (options.isUnreadable === true)
            return Promise.reject(new Error('not an input'));
          return Promise.resolve(text);
        },
        fill: (value, fillOptions) => {
          log.push(`fill:${value.length === 0 ? 'empty' : 'value'}`);
          if (isClosed()) return Promise.reject(CLOSED);
          if (isGone()) return gone('fill', fillOptions);
          text = value;
          return Promise.resolve();
        },
        press: (chord, keyOptions) => {
          log.push(`press:${chord}`);
          pressTimes.push(clock.now());
          holds.push(keyOptions.delay);
          if (options.isMismatching !== true) text += '\n';
          return Promise.resolve();
        },
        pressSequentially: async (key, keyOptions) => {
          if (options.isPressTimed === true)
            await clock.sleep(keyOptions.delay);
          typed += 1;
          log.push('type');
          pressTimes.push(clock.now());
          holds.push(keyOptions.delay);
          if (options.failsOnKey === typed)
            return Promise.reject(new Error('key failed'));
          if (options.isClosingKeyFailing === true && isClosed())
            return Promise.reject(CLOSED);
          if (options.isMismatching !== true) text += key;
          return Promise.resolve();
        },
      };
    },
    async lead(locator, value, { deadline = null, isFocused = false } = {}) {
      const rhythm = planTyping(value, seededRandom(3));
      await typing.lead(locator, {
        rhythm,
        deadline,
        isFocused,
        random: seededRandom(4),
        arm: () => log.push('arm'),
      });
      return rhythm;
    },
  };
}

const lastOf = (values: readonly number[]): number => values.at(-1) ?? -1;

describe('src/script-generation/domain/typing-prelude.ts', () => {
  describe('lead', () => {
    it('approaches, arms right before the click, then types every key', async () => {
      const subject = rig();
      const field = subject.field();

      await subject.lead(field, 'hola');

      expect(subject.log).toStrictEqual([
        'lead',
        'arm',
        'click',
        'read',
        ...Array.from({ length: 4 }, () => 'type'),
      ]);
      expect(field.text()).toBe('hola');
      expect(subject.leads).toStrictEqual([
        { deadline: null, canOvershoot: true },
      ]);
    });

    it('breaks a line with Shift+Enter and never types the line feed itself', async () => {
      const subject = rig();
      const field = subject.field();

      await subject.lead(field, 'a\nb');

      expect(subject.log.filter((entry) => entry !== 'lead')).toStrictEqual([
        'arm',
        'click',
        'read',
        'type',
        'lines',
        'press:Shift+Enter',
        'type',
      ]);
      expect(field.text()).toBe('a\nb');
    });

    it('asks once, and only when there is a line break, whether the field has lines', async () => {
      const plain = rig();
      await plain.lead(plain.field(), 'ab');
      const twice = rig();
      await twice.lead(twice.field(), 'a\nb\nc');

      expect(plain.log).not.toContain('lines');
      expect(twice.log.filter((entry) => entry === 'lines')).toHaveLength(1);
    });

    it.each([
      ['a single-line input', { isSingleLine: true }],
      ['a field that cannot be asked', { isCountFailing: true }],
    ])(
      'stops before a line break in %s and leaves the rest to the closing fill',
      async (_name, options) => {
        const subject = rig();
        const field = subject.field(options);

        await subject.lead(field, 'a\nb');
        await subject.typing.finish(field, 'a\nb');

        expect(subject.log).not.toContain('press:Shift+Enter');
        expect(subject.log.filter((entry) => entry === 'type')).toHaveLength(1);
        expect(subject.log.at(-1)).toBe('fill:value');
      },
    );

    it('arms a focused field before the clear that precedes its first key', async () => {
      const subject = rig();
      const field = subject.field({ text: 'old' });

      await subject.lead(field, 'ab', { isFocused: true });

      expect(subject.log).toStrictEqual([
        'arm',
        'read',
        'fill:empty',
        'type',
        'type',
      ]);
    });

    it('plans a CRLF and a lone CR as one line break', () => {
      const keysOf = (value: string): string[] =>
        planTyping(value, seededRandom(3)).keys.map((item) => item.key);

      expect(keysOf('a\r\nb')).toStrictEqual(['a', '\n', 'b']);
      expect(keysOf('a\rb')).toStrictEqual(['a', '\n', 'b']);
      expect(keysOf('a\n\nb')).toStrictEqual(['a', '\n', '\n', 'b']);
    });

    it('holds each key for its planned hold and bounds each key call', async () => {
      const subject = rig();
      const field = subject.field();

      const rhythm = await subject.lead(field, 'abc');

      expect(subject.holds).toStrictEqual(rhythm.keys.map((key) => key.holdMs));
      expect(subject.pressTimes).toHaveLength(3);
      expect(subject.clock.now()).toBeGreaterThan(rhythm.keys[0]?.gapMs ?? 0);
    });

    it('does not click in when the field already has focus, but still arms before the first key', async () => {
      const subject = rig();
      const field = subject.field();

      await subject.lead(field, 'ab', { isFocused: true });

      expect(subject.log).toStrictEqual(['arm', 'read', 'type', 'type']);
    });

    it('arms a focused field right before its first acting call, not at the start of the gap', async () => {
      const subject = rig();
      const field = subject.field();
      const armedAt: number[] = [];
      const natural = planTyping('ab', seededRandom(3));
      const typing = subject.typing;

      await typing.lead(field, {
        rhythm: natural,
        deadline: FAR_DEADLINE_MS,
        isFocused: true,
        random: seededRandom(4),
        arm: () => armedAt.push(subject.clock.now()),
      });

      expect(armedAt).toHaveLength(1);
      expect(armedAt[0]).toBeGreaterThanOrEqual(
        FAR_DEADLINE_MS - natural.totalMs,
      );
    });

    it('clicks at the motion position, and plainly when the approach gave none', async () => {
      const moved = rig();
      await moved.lead(moved.field(), 'x');
      expect(moved.clicks).toStrictEqual([
        { position: CLICK_POSITION, timeout: BOX_TIMEOUT_MS },
      ]);

      const plain = rig(null);
      const field = plain.field();
      await plain.lead(field, 'x');
      expect(plain.clicks).toStrictEqual([{ timeout: BOX_TIMEOUT_MS }]);
      expect(field.text()).toBe('x');
    });

    it('clears a field that holds text first, and one whose value cannot be read', async () => {
      const filled = rig();
      const filledField = filled.field({ text: 'old' });
      await filled.lead(filledField, 'ab');
      expect(filled.log.slice(0, 5)).toStrictEqual([
        'lead',
        'arm',
        'click',
        'read',
        'fill:empty',
      ]);
      expect(filledField.text()).toBe('ab');

      const isUnreadable = rig();
      const odd = isUnreadable.field({ isUnreadable: true });
      await isUnreadable.lead(odd, 'ab');
      expect(isUnreadable.log).toContain('fill:empty');
    });

    it('never clears an empty field', async () => {
      const subject = rig();
      await subject.lead(subject.field(), 'ab');
      expect(subject.log).not.toContain('fill:empty');
    });

    it('stops at the first key that throws and swallows the error', async () => {
      const subject = rig();
      const field = subject.field({ failsOnKey: 3 });

      await expect(subject.lead(field, 'abcdef')).resolves.toBeDefined();

      expect(subject.log.filter((entry) => entry === 'type')).toHaveLength(3);
      expect(field.text()).toBe('ab');
    });

    it('stops without typing when the click-in throws', async () => {
      const subject = rig();
      const field = subject.field({ shouldFailClick: true });

      await subject.lead(field, 'abc');

      expect(subject.log).not.toContain('type');
    });

    it('does nothing for an empty value', async () => {
      const subject = rig();
      await subject.lead(subject.field(), '');
      expect(subject.log).toStrictEqual([]);
    });
  });

  describe('the recorded window', () => {
    it('ends the typing at the deadline when the natural rhythm fits, waiting for the start', async () => {
      const subject = rig();
      const field = subject.field();

      const rhythm = await subject.lead(field, 'hola mundo', {
        deadline: FAR_DEADLINE_MS,
        isFocused: true,
      });

      const lastKeyAt = lastOf(subject.pressTimes);
      const lastKey = rhythm.keys.at(-1);
      expect(lastKeyAt + (lastKey?.holdMs ?? 0) + 8).toBeLessThanOrEqual(
        FAR_DEADLINE_MS + 1,
      );
      expect(lastKeyAt).toBeGreaterThan(FAR_DEADLINE_MS - 400);
      expect(subject.holds).toStrictEqual(rhythm.keys.map((key) => key.holdMs));
    });

    it('gives every key call time to release its key, the last one before the deadline too', async () => {
      const subject = rig();
      const field = subject.field();
      // A key call costs its round trips on top of its hold; one whose timeout
      // ends during the hold never sends the key up.
      const callLatencyMs = 10;
      const released: string[] = [];
      const pressing = {
        ...field,
        pressSequentially: async (
          key: string,
          options: { delay: number; timeout: number },
        ) => {
          if (options.timeout < options.delay + callLatencyMs) {
            await subject.clock.sleep(options.timeout);
            throw new Error(`Timeout ${String(options.timeout)}ms exceeded.`);
          }
          await field.pressSequentially(key, options);
          released.push(key);
        },
      };

      await subject.lead(pressing, 'hola', {
        deadline: FAR_DEADLINE_MS,
        isFocused: true,
      });

      expect(released).toStrictEqual(['h', 'o', 'l', 'a']);
    });

    it('asks the click-in to end where the typing has to start', async () => {
      const subject = rig();
      const field = subject.field();

      const rhythm = await subject.lead(field, 'hola', {
        deadline: FAR_DEADLINE_MS,
      });

      expect(subject.leads[0]?.deadline).toBeCloseTo(
        FAR_DEADLINE_MS - rhythm.totalMs,
        6,
      );
    });

    it('compresses the rhythm when the window is shorter than the natural one', async () => {
      const subject = rig();
      const field = subject.field();
      const natural = planTyping('hola mundo', seededRandom(3));
      const window = natural.totalMs * 0.6;

      await subject.lead(field, 'hola mundo', {
        deadline: window,
        isFocused: true,
      });

      expect(field.text()).toBe('hola mundo');
      expect(subject.clock.now()).toBeLessThanOrEqual(window);
      expect(subject.holds[0]).toBeLessThan(natural.keys[0]?.holdMs ?? 0);
    });

    it.each([0.3, 0.6])(
      'types every key of a long value before the deadline when the window is %f of the natural one',
      async (share) => {
        const subject = rig();
        const field = subject.field({ isPressTimed: true });
        const value = 'a longer value of forty-four characters, typed';
        const natural = planTyping(value, seededRandom(3));
        const window = natural.totalMs * share;

        await subject.lead(field, value, { deadline: window, isFocused: true });

        expect(subject.log.filter((entry) => entry === 'type')).toHaveLength(
          value.length,
        );
        expect(lastOf(subject.pressTimes)).toBeLessThan(window);
        expect(field.text()).toBe(value);
      },
    );

    it('types nothing, clicks nothing and leaves the field to the fill when the window is below the floor', async () => {
      const subject = rig();
      const field = subject.field();

      await subject.lead(field, 'hola mundo', { deadline: 20 });

      expect(subject.log).toStrictEqual([]);
      expect(field.text()).toBe('');
    });

    it('types nothing when the click-in leaves too little time for the rhythm', async () => {
      const subject = rig();
      const natural = planTyping('hola mundo', seededRandom(3));
      const field = subject.field();
      const floorWindow = natural.keys.length * 15;

      await subject.lead(field, 'hola mundo', { deadline: floorWindow - 1 });

      expect(subject.log).not.toContain('type');
    });

    it('spends one bound on the whole clear of a field that is not there, not one per call', async () => {
      const subject = rig();
      const natural = planTyping('hola mundo', seededRandom(3));
      const field = subject.field({ isMissing: true });
      const deadline = natural.totalMs * 0.8;

      await subject.lead(field, 'hola mundo', { deadline, isFocused: true });

      expect(subject.log).toContain('read');
      expect(subject.clock.now()).toBeLessThanOrEqual(deadline + 1);
      expect(subject.log).not.toContain('type');
    });

    it('asks each call of the clear for what is left of the window at that moment', async () => {
      const subject = rig();
      const field = subject.field({ isMissing: true });
      const deadline = 400;

      await subject.lead(field, 'ab', { deadline, isFocused: true });

      expect(subject.timeouts.map((call) => call.call)).toStrictEqual([
        'read',
        'fill',
      ]);
      for (const call of subject.timeouts) {
        expect(call.ms).toBeGreaterThanOrEqual(1);
        expect(call.at + call.ms).toBeLessThanOrEqual(deadline + 1);
      }
    });

    it('stops typing at the deadline and leaves the rest to the fill when it runs late', async () => {
      const subject = rig();
      const natural = planTyping('abcdefghij', seededRandom(3));
      const field = subject.field();
      const slow = {
        ...field,
        pressSequentially: (
          key: string,
          options: { delay: number; timeout: number },
        ) => {
          subject.clock.sleep(400).catch(() => undefined);
          return field.pressSequentially(key, options);
        },
      };

      await subject.lead(slow, 'abcdefghij', {
        deadline: natural.totalMs + 50,
        isFocused: true,
      });

      expect(field.text().length).toBeLessThan(10);
    });
  });

  describe('finish', () => {
    it('does nothing more when the field holds the exact value', async () => {
      const subject = rig();
      const field = subject.field({ text: 'a"b' });

      await subject.typing.finish(field, 'a"b');

      expect(subject.log).toStrictEqual(['read']);
    });

    it('fills with the value when the typed text differs', async () => {
      const subject = rig();
      const field = subject.field({ text: 'a' });

      await subject.typing.finish(field, 'ab€');

      expect(subject.log).toStrictEqual(['read', 'fill:value']);
      expect(field.text()).toBe('ab€');
    });

    it('fills when the value cannot be read, and keeps the strict error of a failing fill', async () => {
      const subject = rig();
      const odd = subject.field({ isUnreadable: true });
      await subject.typing.finish(odd, 'x');
      expect(odd.text()).toBe('x');

      const broken = {
        ...subject.field(),
        fill: () => Promise.reject(new Error('Timeout 30000ms exceeded.')),
      };
      await expect(subject.typing.finish(broken, 'x')).rejects.toThrow(
        'Timeout 30000ms exceeded.',
      );
    });

    it('bounds its read, so a missing field fails once at the strict fill and not after two default timeouts', async () => {
      const subject = rig();
      const missing = subject.field({ isMissing: true });

      await expect(subject.typing.finish(missing, 'x')).rejects.toThrow(
        'not found',
      );

      const read = subject.timeouts.find((entry) => entry.call === 'read');
      const fill = subject.timeouts.find((entry) => entry.call === 'fill');
      expect(read?.ms).toBeLessThanOrEqual(KEY_TIMEOUT_MS);
      expect(fill?.at).toBeLessThanOrEqual(KEY_TIMEOUT_MS);
    });

    it('recovers a field that dropped keys during typing', async () => {
      const subject = rig();
      const field = subject.field({ isMismatching: true });

      await subject.lead(field, 'abc');
      await subject.typing.finish(field, 'abc');

      expect(field.text()).toBe('abc');
    });
  });

  describe('finish after a field that went away', () => {
    it('counts the fill as done, at once, when the page removed the field after every key went in', async () => {
      const subject = rig();
      const field = subject.field({ vanishesAfterKeys: 6 });
      await subject.lead(field, '123456');
      const startedAt = subject.clock.now();

      await expect(
        subject.typing.finish(field, '123456'),
      ).resolves.toBeUndefined();

      expect(subject.log).not.toContain('fill:value');
      expect(subject.timeouts).toStrictEqual([]);
      expect(subject.clock.now()).toBe(startedAt);
    });

    it('counts the fill as done when the page leaves between the first check and the read', async () => {
      const subject = rig();
      const field = subject.field();
      await subject.lead(field, '123456');
      let counts = 0;
      const leaving = {
        ...field,
        count: () => {
          counts += 1;
          return Promise.resolve(counts === 1 ? 1 : 0);
        },
        inputValue: () =>
          Promise.reject(new Error('Execution context was destroyed')),
        fill: () => Promise.reject(new Error('Timeout 30000ms exceeded.')),
      };

      await expect(
        subject.typing.finish(leaving, '123456'),
      ).resolves.toBeUndefined();
      expect(counts).toBe(2);
    });

    it('counts the fill as done when the page closed itself after every key went in', async () => {
      const subject = rig();
      const field = subject.field({ closesAfterKeys: 6 });
      await subject.lead(field, '123456');

      await expect(
        subject.typing.finish(field, '123456'),
      ).resolves.toBeUndefined();

      expect(subject.log).not.toContain('fill:value');
    });

    it('keeps the failure of a count that fails on a page that is still open', async () => {
      const subject = rig();
      const field = subject.field({ text: '123456' });
      await subject.lead(field, '123456');
      const broken = {
        ...field,
        count: () => Promise.reject(new Error('Protocol error')),
        inputValue: () => Promise.resolve('other'),
        fill: () => Promise.reject(new Error('strict fill failed')),
      };

      await expect(subject.typing.finish(broken, '123456')).rejects.toThrow(
        'strict fill failed',
      );
    });

    it('keeps the strict failure when the page closed before every key went in', async () => {
      const subject = rig();
      const field = subject.field({ closesAfterKeys: 3, failsOnKey: 4 });
      await subject.lead(field, '123456');

      await expect(subject.typing.finish(field, '123456')).rejects.toThrow(
        'closed',
      );
    });

    it('counts the fill as done when the last key itself closed the page and its call failed', async () => {
      const subject = rig();
      const field = subject.field({
        closesAfterKeys: 6,
        isClosingKeyFailing: true,
      });

      await subject.lead(field, '123456');

      await expect(
        subject.typing.finish(field, '123456'),
      ).resolves.toBeUndefined();
      expect(subject.log).not.toContain('fill:value');
    });

    it('counts the fill as done, at once, when the last key went in and its call failed because the page left', async () => {
      const subject = rig();
      const field = subject.field({ vanishesAfterKeys: 6, failsOnKey: 6 });
      await subject.lead(field, '123456');
      const startedAt = subject.clock.now();

      await expect(
        subject.typing.finish(field, '123456'),
      ).resolves.toBeUndefined();

      expect(subject.log).not.toContain('fill:value');
      expect(subject.timeouts).toStrictEqual([]);
      expect(subject.clock.now()).toBe(startedAt);
    });

    it('keeps the strict failure when an earlier key failed and the page left', async () => {
      const subject = rig();
      const field = subject.field({ vanishesAfterKeys: 3, failsOnKey: 3 });
      await subject.lead(field, '123456');

      await expect(subject.typing.finish(field, '123456')).rejects.toThrow(
        'not found',
      );
    });

    it('still fills when the last key failed and the field is in the page', async () => {
      const subject = rig();
      const field = subject.field({ failsOnKey: 6 });
      await subject.lead(field, '123456');

      await subject.typing.finish(field, '123456');

      expect(subject.log).toContain('fill:value');
      expect(field.text()).toBe('123456');
    });

    it('keeps the strict failure when an earlier key closed the page', async () => {
      const subject = rig();
      const field = subject.field({
        closesAfterKeys: 3,
        isClosingKeyFailing: true,
      });
      await subject.lead(field, '123456');

      await expect(subject.typing.finish(field, '123456')).rejects.toThrow(
        'closed',
      );
    });

    it('keeps the strict failure when the field went away before every key went in', async () => {
      const subject = rig();
      const field = subject.field({ vanishesAfterKeys: 3, failsOnKey: 4 });
      await subject.lead(field, '123456');

      await expect(subject.typing.finish(field, '123456')).rejects.toThrow(
        'not found',
      );
      expect(subject.log.at(-1)).toBe('fill:value');
    });

    it('keeps the strict failure when typing stopped at the deadline and the field then went away', async () => {
      const subject = rig();
      const natural = planTyping('123456', seededRandom(3));
      const field = subject.field({ vanishesAfterKeys: 2 });
      const slow = {
        ...field,
        pressSequentially: (
          key: string,
          options: { delay: number; timeout: number },
        ) => {
          subject.clock.sleep(400).catch(() => undefined);
          return field.pressSequentially(key, options);
        },
      };
      await subject.lead(slow, '123456', {
        deadline: natural.totalMs + 50,
        isFocused: true,
      });
      expect(
        subject.log.filter((entry) => entry === 'type').length,
      ).toBeLessThan(6);

      await expect(subject.typing.finish(slow, '123456')).rejects.toThrow(
        'not found',
      );
    });

    it('keeps the strict failure of a field that is missing when its own lead never ran', async () => {
      const subject = rig();
      await subject.lead(subject.field(), 'ab');
      await subject.typing.finish(subject.field({ text: 'ab' }), 'ab');

      await expect(
        subject.typing.finish(subject.field({ isMissing: true }), 'x'),
      ).rejects.toThrow('not found');
    });

    it('still fills a field that is there with another value after every key went in', async () => {
      const subject = rig();
      const field = subject.field({ isMismatching: true });
      await subject.lead(field, 'abc');

      await subject.typing.finish(field, 'abc');

      expect(subject.log.slice(-4)).toStrictEqual([
        'count',
        'read',
        'count',
        'fill:value',
      ]);
      expect(field.text()).toBe('abc');
    });
  });

  it('passes the key timeout to every key call', async () => {
    const subject = rig();
    const seen: number[] = [];
    const field = subject.field();
    const spy = {
      ...field,
      pressSequentially: (
        key: string,
        options: { delay: number; timeout: number },
      ) => {
        seen.push(options.timeout);
        return field.pressSequentially(key, options);
      },
    };

    await subject.lead(spy, 'ab', { isFocused: true });

    expect(seen).toStrictEqual([KEY_TIMEOUT_MS, KEY_TIMEOUT_MS]);
  });
});
