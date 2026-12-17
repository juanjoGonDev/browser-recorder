import { describe, expect, it } from 'vitest';

import {
  loadPointerPrelude,
  seededRandom,
  virtualTime,
} from '../../support/load-input-preludes.ts';
import type {
  Box,
  FakeLocator,
  FakePage,
  FakeSession,
  LeadOptions,
  Point,
  TrialOptions,
} from '../../support/load-input-preludes.ts';

const { createPointing } = loadPointerPrelude();

const BUTTON: Box = { x: 900, y: 400, width: 120, height: 40 };
const VIEWPORT = { clientWidth: 1280, clientHeight: 720 };
const TRIAL_TIMEOUT_MS = 250;
const UNWINDOWED_TRIAL_TIMEOUT_MS = 2000;
const BOX_TIMEOUT_MS = 1000;
const AFTER_ACTION_LOOKUP_MS = 50;

interface Rig {
  readonly pointing: ReturnType<typeof createPointing>;
  readonly moves: Point[];
  readonly calls: string[];
  readonly trials: TrialOptions[];
  readonly clock: ReturnType<typeof virtualTime>;
  readonly boxTimeouts: number[];
  page(): FakePage;
  locator(boxes: readonly (Box | null)[], page?: FakePage): FakeLocator;
  options(overrides?: Partial<LeadOptions>): LeadOptions;
}

function rig(
  settings: {
    metrics?: 'ok' | 'fails';
    shouldFailMove?: boolean;
    moveCostMs?: number;
    shouldFailTrial?: boolean;
    guard?: <T>(promise: Promise<T>) => Promise<T>;
    isFailed?: () => boolean;
  } = {},
): Rig {
  const clock = virtualTime();
  const moves: Point[] = [];
  const calls: string[] = [];
  const trials: TrialOptions[] = [];
  const boxTimeouts: number[] = [];
  const session: FakeSession = {
    send: (method) => {
      calls.push(method);
      if (settings.metrics === 'fails') {
        return Promise.reject(new Error('no metrics'));
      }
      return Promise.resolve({ cssLayoutViewport: VIEWPORT });
    },
    detach: () => {
      calls.push('detach');
      return Promise.resolve();
    },
  };
  const pointing = createPointing({
    context: { newCDPSession: () => Promise.resolve(session) },
    sleep: clock.sleep,
    now: clock.now,
    guard: settings.guard ?? ((promise) => promise),
    isFailed: settings.isFailed ?? (() => false),
  });
  const page = (): FakePage => ({
    mouse: {
      move: (x, y) => {
        if (settings.shouldFailMove === true) {
          return Promise.reject(new Error('move failed'));
        }
        moves.push({ x, y });
        if (settings.moveCostMs !== undefined) {
          clock.sleep(settings.moveCostMs).catch(() => undefined);
        }
        return Promise.resolve();
      },
    },
  });
  return {
    pointing,
    moves,
    calls,
    trials,
    clock,
    boxTimeouts,
    page,
    locator(boxes, owner = page()) {
      let measured = 0;
      return {
        page: () => owner,
        boundingBox: ({ timeout }) => {
          boxTimeouts.push(timeout);
          const index = Math.min(measured, boxes.length - 1);
          measured += 1;
          return Promise.resolve(boxes[index] ?? null);
        },
      };
    },
    options: (overrides = {}) => ({
      random: seededRandom(5),
      deadline: null,
      canOvershoot: false,
      trial: (options) => {
        if (settings.shouldFailTrial === true) {
          return Promise.reject(new Error('covered'));
        }
        trials.push(options);
        return Promise.resolve();
      },
      ...overrides,
    }),
  };
}

const isInside = (point: Point, box: Box): boolean =>
  point.x > box.x &&
  point.x < box.x + box.width &&
  point.y > box.y &&
  point.y < box.y + box.height;

const distance = (a: Point, b: Point): number =>
  Math.hypot(a.x - b.x, a.y - b.y);

describe('src/script-generation/domain/pointer-prelude.ts', () => {
  describe('lead', () => {
    it('reads the layout metrics through a session it detaches, then moves along a path into the box', async () => {
      const subject = rig();
      const locator = subject.locator([BUTTON]);

      const { position } = await subject.pointing.lead(
        locator,
        subject.options(),
      );

      expect(subject.calls).toStrictEqual(['Page.getLayoutMetrics', 'detach']);
      expect(subject.moves.length).toBeGreaterThan(7);
      const last = subject.moves.at(-1);
      expect(last !== undefined && isInside(last, BUTTON)).toBe(true);
      expect(position).toStrictEqual({
        x: (last?.x ?? 0) - BUTTON.x,
        y: (last?.y ?? 0) - BUTTON.y,
      });
    });

    it('does a trial inside a window with the short trial timeout', async () => {
      const subject = rig();

      const { position } = await subject.pointing.lead(
        subject.locator([BUTTON]),
        subject.options({ deadline: 5000 }),
      );

      expect(subject.trials).toStrictEqual([
        { position, timeout: TRIAL_TIMEOUT_MS },
      ]);
    });

    it('gives the trial a long timeout when no window is waiting, so a slow machine keeps the human motion', async () => {
      const subject = rig();

      const { position } = await subject.pointing.lead(
        subject.locator([BUTTON]),
        subject.options(),
      );

      expect(subject.trials).toStrictEqual([
        { position, timeout: UNWINDOWED_TRIAL_TIMEOUT_MS },
      ]);
    });

    it('spends the natural duration of the path when there is no deadline', async () => {
      const subject = rig();

      await subject.pointing.lead(subject.locator([BUTTON]), subject.options());

      const spent = subject.clock.now();
      expect(spent).toBeGreaterThan(100);
      expect(spent).toBeLessThanOrEqual(1100);
    });

    it('fits the path into the time before the deadline, with fewer steps', async () => {
      const natural = rig();
      await natural.pointing.lead(natural.locator([BUTTON]), natural.options());
      const subject = rig();

      await subject.pointing.lead(
        subject.locator([BUTTON]),
        subject.options({ deadline: 200 }),
      );

      expect(subject.clock.now()).toBeLessThanOrEqual(200);
      expect(subject.moves.length).toBeLessThan(natural.moves.length);
      expect(subject.moves.length).toBeGreaterThan(0);
    });

    it('skips the moves it is already late for when each one is slow, and still ends on the target', async () => {
      const natural = rig();
      await natural.pointing.lead(natural.locator([BUTTON]), natural.options());
      const window = 200;
      const slowMoveMs = 30;
      const subject = rig({ moveCostMs: slowMoveMs });
      const owner = subject.page();

      await subject.pointing.lead(
        subject.locator([BUTTON], owner),
        subject.options({ deadline: window }),
      );

      expect(subject.clock.now()).toBeLessThanOrEqual(window + slowMoveMs * 2);
      expect(subject.moves.length).toBeLessThan(natural.moves.length / 2);
      expect(subject.moves.at(-1)).toStrictEqual(
        subject.pointing.stateOf(owner),
      );
    });

    it('sends every move of the path when there is no window, however slow each one is', async () => {
      const natural = rig();
      await natural.pointing.lead(natural.locator([BUTTON]), natural.options());
      const slow = rig({ moveCostMs: 30 });

      await slow.pointing.lead(slow.locator([BUTTON]), slow.options());

      expect(slow.moves).toStrictEqual(natural.moves);
    });

    it('moves nothing when the deadline leaves no room, and still answers with no position', async () => {
      const subject = rig();

      const result = await subject.pointing.lead(
        subject.locator([BUTTON]),
        subject.options({ deadline: 10 }),
      );

      expect(subject.moves).toStrictEqual([]);
      expect(result).toStrictEqual({ position: null });
      expect(subject.trials).toStrictEqual([]);
    });

    it('caps every box read at the box timeout and at what is left before the deadline', async () => {
      const subject = rig();
      await subject.pointing.lead(subject.locator([BUTTON]), subject.options());
      expect(subject.boxTimeouts).toStrictEqual([
        BOX_TIMEOUT_MS,
        BOX_TIMEOUT_MS,
      ]);
      const late = rig();

      await late.pointing.lead(
        late.locator([BUTTON]),
        late.options({ deadline: 300 }),
      );

      expect(Math.max(...late.boxTimeouts)).toBeLessThanOrEqual(300);
      expect(Math.min(...late.boxTimeouts)).toBeGreaterThanOrEqual(1);
    });
  });

  describe('when nothing can be measured or moved', () => {
    it('does not move when the layout metrics cannot be read, and detaches', async () => {
      const subject = rig({ metrics: 'fails' });

      const result = await subject.pointing.lead(
        subject.locator([BUTTON]),
        subject.options(),
      );

      expect(result).toStrictEqual({ position: null });
      expect(subject.moves).toStrictEqual([]);
      expect(subject.calls).toStrictEqual(['Page.getLayoutMetrics', 'detach']);
    });

    it('does not move when the box cannot be measured', async () => {
      const subject = rig();

      const result = await subject.pointing.lead(
        subject.locator([null]),
        subject.options(),
      );

      expect(result).toStrictEqual({ position: null });
      expect(subject.moves).toStrictEqual([]);
      expect(subject.calls).toStrictEqual([]);
    });

    it('answers with no position when a move throws, and does not try the trial', async () => {
      const subject = rig({ shouldFailMove: true });

      const result = await subject.pointing.lead(
        subject.locator([BUTTON]),
        subject.options(),
      );

      expect(result).toStrictEqual({ position: null });
      expect(subject.trials).toStrictEqual([]);
    });
  });

  describe('a target that moved or is covered', () => {
    const moved: Box = { x: 100, y: 100, width: 120, height: 40 };

    it('gives no position when the point is outside the fresh box, and rests at its centre', async () => {
      const subject = rig();
      const page = subject.page();

      const result = await subject.pointing.lead(
        subject.locator([BUTTON, moved], page),
        subject.options(),
      );

      expect(result).toStrictEqual({ position: null });
      expect(subject.trials).toStrictEqual([]);
      expect(subject.pointing.stateOf(page)).toStrictEqual({ x: 160, y: 120 });
    });

    it('gives no position when the trial fails, and rests at the centre of the box', async () => {
      const subject = rig({ shouldFailTrial: true });
      const page = subject.page();

      const result = await subject.pointing.lead(
        subject.locator([BUTTON], page),
        subject.options(),
      );

      expect(result).toStrictEqual({ position: null });
      expect(subject.pointing.stateOf(page)).toStrictEqual({ x: 960, y: 420 });
    });

    it('gives no position when the box disappears after the approach', async () => {
      const subject = rig();

      const result = await subject.pointing.lead(
        subject.locator([BUTTON, null]),
        subject.options(),
      );

      expect(result).toStrictEqual({ position: null });
      expect(subject.trials).toStrictEqual([]);
    });

    it('keeps the position without a trial for an action that has none, such as select', async () => {
      const subject = rig();
      const page = subject.page();

      const { position } = await subject.pointing.lead(
        subject.locator([BUTTON], page),
        subject.options({ trial: null }),
      );

      expect(position).not.toBeNull();
      expect(subject.trials).toStrictEqual([]);
      const state = subject.pointing.stateOf(page);
      expect(state !== undefined && isInside(state, BUTTON)).toBe(true);
    });
  });

  describe('where the pointer is after an action without motion of ours', () => {
    const noTime = (subject: Rig): number => subject.clock.now() + 1;

    it('measures nothing and opens no session when the window is below the floor of any motion', async () => {
      const subject = rig();

      const result = await subject.pointing.lead(
        subject.locator([BUTTON]),
        subject.options({ deadline: noTime(subject) }),
      );

      expect(result).toStrictEqual({ position: null });
      expect(subject.boxTimeouts).toStrictEqual([]);
      expect(subject.calls).toStrictEqual([]);
    });

    it('forgets the point of the page, since the plain action ends at a box it never measured', async () => {
      const subject = rig();
      const page = subject.page();
      await subject.pointing.lead(
        subject.locator([BUTTON], page),
        subject.options(),
      );
      expect(subject.pointing.stateOf(page)).toBeDefined();

      await subject.pointing.lead(
        subject.locator([BUTTON], page),
        subject.options({ deadline: noTime(subject) }),
      );

      expect(subject.pointing.stateOf(page)).toBeUndefined();
    });

    it('keeps the point for an action that sends no mouse event, in a window with no time too', async () => {
      const subject = rig();
      const page = subject.page();
      await subject.pointing.lead(
        subject.locator([BUTTON], page),
        subject.options(),
      );
      const before = subject.pointing.stateOf(page);

      await subject.pointing.lead(
        subject.locator([BUTTON], page),
        subject.options({ deadline: noTime(subject), isPointerMoved: false }),
      );

      expect(subject.pointing.stateOf(page)).toStrictEqual(before);
    });

    it('rests at the centre of the box after a plain action, and not after a select', async () => {
      const plain = rig({ metrics: 'fails' });
      const plainPage = plain.page();
      await plain.pointing.lead(
        plain.locator([BUTTON], plainPage),
        plain.options(),
      );
      const select = rig({ metrics: 'fails' });
      const selectPage = select.page();
      await select.pointing.lead(
        select.locator([BUTTON], selectPage),
        select.options({ isPointerMoved: false }),
      );

      expect(plain.pointing.stateOf(plainPage)).toStrictEqual({
        x: 960,
        y: 420,
      });
      expect(select.pointing.stateOf(selectPage)).toBeUndefined();
    });

    it('rests at the centre of the drop box when a carry had no motion, and forgets it with no box', async () => {
      const subject = rig({ metrics: 'fails' });
      const page = subject.page();

      const dropped = await subject.pointing.carry(
        subject.locator([BUTTON], page),
        { random: seededRandom(5), deadline: null },
      );
      const afterBox = subject.pointing.stateOf(page);
      await subject.pointing.carry(subject.locator([null], page), {
        random: seededRandom(5),
        deadline: null,
      });

      expect(dropped).toBeNull();
      expect(afterBox).toStrictEqual({ x: 960, y: 420 });
      expect(subject.pointing.stateOf(page)).toBeUndefined();
    });

    it('rests at the centre of a box that a plain drag ended on', async () => {
      const subject = rig();
      const page = subject.page();

      await subject.pointing.rest(subject.locator([BUTTON], page), null);
      const afterBox = subject.pointing.stateOf(page);
      await subject.pointing.rest(subject.locator([null], page), null);

      expect(afterBox).toStrictEqual({ x: 960, y: 420 });
      expect(subject.pointing.stateOf(page)).toBeUndefined();
    });

    it('measures the box a plain drag ended on with a short lookup, since the page may have removed it', async () => {
      const subject = rig();

      await subject.pointing.rest(
        subject.locator([BUTTON], subject.page()),
        null,
      );

      expect(subject.boxTimeouts).toStrictEqual([AFTER_ACTION_LOOKUP_MS]);
    });
  });

  describe('the bookkeeping after a plain drag near the next step', () => {
    it.each([
      [10, 10],
      [-30, 1],
    ])(
      'waits no longer than what is left before the next step (%i ms left)',
      async (leftMs, lookupMs) => {
        const subject = rig();

        await subject.pointing.rest(
          subject.locator([BUTTON], subject.page()),
          subject.clock.now() + leftMs,
        );

        expect(subject.boxTimeouts).toStrictEqual([lookupMs]);
      },
    );
  });

  describe('the pointer state of a page', () => {
    it('starts the next approach where the last one ended', async () => {
      const subject = rig();
      const page = subject.page();
      await subject.pointing.lead(
        subject.locator([BUTTON], page),
        subject.options(),
      );
      const end = subject.pointing.stateOf(page);
      subject.moves.length = 0;
      const other: Box = { x: 100, y: 500, width: 100, height: 40 };

      await subject.pointing.lead(
        subject.locator([other], page),
        subject.options({ random: seededRandom(9) }),
      );

      expect(end).toBeDefined();
      expect(
        distance(subject.moves[0] ?? { x: 0, y: 0 }, end ?? { x: 0, y: 0 }),
      ).toBeLessThan(5);
    });

    it('is shared by two locators of one page, such as an iframe target and a main frame one', async () => {
      const subject = rig();
      const page = subject.page();
      const framed: Box = { x: 300, y: 200, width: 80, height: 30 };
      await subject.pointing.lead(
        subject.locator([framed], page),
        subject.options(),
      );
      const end = subject.pointing.stateOf(page);
      subject.moves.length = 0;

      await subject.pointing.lead(
        subject.locator([BUTTON], page),
        subject.options({ random: seededRandom(9) }),
      );

      expect(
        distance(subject.moves[0] ?? { x: 0, y: 0 }, end ?? { x: 0, y: 0 }),
      ).toBeLessThan(5);
      expect(
        subject.moves.at(-1) !== undefined &&
          isInside(subject.moves.at(-1) ?? { x: 0, y: 0 }, BUTTON),
      ).toBe(true);
    });

    it('does not carry over to a new page, which starts from a random visible point', async () => {
      const subject = rig();
      const first = subject.page();
      await subject.pointing.lead(
        subject.locator([BUTTON], first),
        subject.options(),
      );
      const end = subject.pointing.stateOf(first);
      subject.moves.length = 0;
      const second = subject.page();
      expect(subject.pointing.stateOf(second)).toBeUndefined();

      await subject.pointing.lead(
        subject.locator([BUTTON], second),
        subject.options({ random: seededRandom(9) }),
      );

      expect(
        distance(subject.moves[0] ?? { x: 0, y: 0 }, end ?? { x: 0, y: 0 }),
      ).toBeGreaterThan(5);
      expect(subject.pointing.stateOf(first)).toStrictEqual(end);
    });
  });

  describe('a failure of the replay', () => {
    it('is rethrown from the approach and is not swallowed as a motion error', async () => {
      const failure = new Error('blocked');
      let isFailed = false;
      const subject = rig({
        isFailed: () => isFailed,
        guard: (promise) => {
          isFailed = true;
          return promise.then(() => Promise.reject(failure));
        },
      });

      await expect(
        subject.pointing.lead(subject.locator([BUTTON]), subject.options()),
      ).rejects.toBe(failure);
    });

    it('is not rethrown while the replay is healthy, even when the guard rejects', async () => {
      const subject = rig({
        guard: (promise) =>
          promise.then(() => Promise.reject(new Error('flaky'))),
      });

      await expect(
        subject.pointing.lead(subject.locator([BUTTON]), subject.options()),
      ).resolves.toStrictEqual({ position: null });
    });
  });

  describe('carry', () => {
    it('glides to the destination slower than a free move and answers with the position inside its box', async () => {
      const subject = rig();
      const page = subject.page();
      const source: Box = { x: 100, y: 100, width: 100, height: 60 };
      await subject.pointing.lead(
        subject.locator([source], page),
        subject.options(),
      );
      const free = subject.clock.now();
      subject.moves.length = 0;
      const drop: Box = { x: 700, y: 560, width: 100, height: 60 };

      const position = await subject.pointing.carry(
        subject.locator([drop, drop], page),
        {
          random: seededRandom(5),
          deadline: null,
        },
      );

      expect(position).not.toBeNull();
      const last = subject.moves.at(-1);
      expect(last !== undefined && isInside(last, drop)).toBe(true);
      expect(subject.clock.now() - free).toBeGreaterThan(0);
      expect(position).toStrictEqual({
        x: (last?.x ?? 0) - drop.x,
        y: (last?.y ?? 0) - drop.y,
      });
    });

    it('answers null when the destination cannot be measured or moved to', async () => {
      const subject = rig();
      expect(
        await subject.pointing.carry(subject.locator([null]), {
          random: seededRandom(1),
          deadline: null,
        }),
      ).toBeNull();
      const moved = rig();
      expect(
        await moved.pointing.carry(
          moved.locator([BUTTON, { ...BUTTON, x: 0, y: 0 }]),
          {
            random: seededRandom(1),
            deadline: null,
          },
        ),
      ).toBeNull();
    });
  });

  describe('glide in a window below the floor of a motion', () => {
    const shortWindowMs = 20;
    const glideOptions = (overrides: object = {}) => ({
      random: seededRandom(5),
      deadline: shortWindowMs,
      canOvershoot: false,
      slowdown: 1,
      ...overrides,
    });

    it('answers null and moves nothing by default', async () => {
      const subject = rig();

      const landed = await subject.pointing.glide(
        subject.page(),
        BUTTON,
        glideOptions(),
      );

      expect(landed).toBeNull();
      expect(subject.moves).toStrictEqual([]);
    });

    it('sends one direct move to the target inside the box when it may jump', async () => {
      const subject = rig();
      const page = subject.page();

      const landed = await subject.pointing.glide(
        page,
        BUTTON,
        glideOptions({ canJump: true }),
      );

      expect(subject.moves).toHaveLength(1);
      expect(landed).toStrictEqual(subject.moves[0]);
      expect(landed !== null && isInside(landed, BUTTON)).toBe(true);
      expect(subject.pointing.stateOf(page)).toStrictEqual(landed);
    });

    it('answers null after a failing jump and forgets the pointer', async () => {
      const subject = rig({ shouldFailMove: true });
      const page = subject.page();

      const landed = await subject.pointing.glide(
        page,
        BUTTON,
        glideOptions({ canJump: true }),
      );

      expect(landed).toBeNull();
      expect(subject.pointing.stateOf(page)).toBeUndefined();
    });

    it('still glides along a path when the window holds the floor', async () => {
      const subject = rig();

      await subject.pointing.glide(
        subject.page(),
        BUTTON,
        glideOptions({ canJump: true, deadline: null }),
      );

      expect(subject.moves.length).toBeGreaterThan(1);
    });
  });

  describe('visibleOf', () => {
    it('answers the layout viewport of the page and detaches', async () => {
      const subject = rig();

      const visible = await subject.pointing.visibleOf(subject.page());

      expect(visible).toStrictEqual({ width: 1280, height: 720 });
      expect(subject.calls).toStrictEqual(['Page.getLayoutMetrics', 'detach']);
    });

    it('answers null when the metrics cannot be read', async () => {
      const subject = rig({ metrics: 'fails' });

      expect(await subject.pointing.visibleOf(subject.page())).toBeNull();
    });
  });
});
