import { describe, expect, it } from 'vitest';

import { concurrentClock } from '../../support/concurrent-clock.ts';
import { failureSignal } from '../../support/failure-signal.ts';
import {
  loadInputPrelude,
  seededRandom,
} from '../../support/load-input-preludes.ts';
import type { InputPlan, Point } from '../../support/load-input-preludes.ts';

const { createInput } = loadInputPrelude();

const START_MS = 5000;
const CARRY_END_MARGIN_MS = 50;
const POSITION: Point = { x: 11, y: 6 };
const DROP_POSITION: Point = { x: 21, y: 9 };
const LEAD_END_MARGIN_MS = 25;
const FAR_MS = 5000;

interface RigOptions {
  readonly isHuman?: boolean;
  readonly position?: Point | null;
  readonly dropPosition?: Point | null;
  readonly failsOn?: string;
  readonly shouldApproachThrow?: boolean;
  readonly isApproachHanging?: boolean;
  /** How long every lead of a part takes; Infinity never ends. */
  readonly leadCostMs?: number;
  readonly guard?: <T>(promise: Promise<T>) => Promise<T>;
  readonly isFailed?: () => boolean;
}

function rig(options: RigOptions = {}) {
  const clock = concurrentClock();
  const stamps = new Map<string, number>();
  const leadCost = (): Promise<void> => {
    const cost = options.leadCostMs;
    if (cost === undefined) return Promise.resolve();
    return cost === Infinity
      ? new Promise<never>(() => undefined)
      : clock.sleep(cost);
  };
  const log: string[] = [];
  const ordinals: string[] = [];
  const approachOptions: { deadline: number | null; canOvershoot: boolean }[] =
    [];
  const carryOptions: { deadline: number | null }[] = [];
  const restDeadlines: (number | null)[] = [];
  const leadFlags: (boolean | undefined)[] = [];
  const calls: object[] = [];
  const failIf = (name: string): Promise<void> =>
    options.failsOn === name
      ? Promise.reject(new Error(`${name} failed`))
      : Promise.resolve();
  const page = {
    mouse: {
      down: () => {
        log.push('down');
        return failIf('down');
      },
      up: () => {
        log.push('up');
        return Promise.resolve();
      },
    },
  };
  const record =
    (name: string) =>
    (...args: object[]): Promise<void> => {
      log.push(name);
      stamps.set(name, clock.now());
      calls.push({ name, args });
      return failIf(name);
    };
  const locator = (label: string) => ({
    label,
    page: () => page,
    click: record(`${label}.click`),
    dblclick: record(`${label}.dblclick`),
    setChecked: record(`${label}.setChecked`),
    selectOption: record(`${label}.selectOption`),
    hover: record(`${label}.hover`),
    dragTo: record(`${label}.dragTo`),
  });
  const pointing = {
    lead: (
      _locator: unknown,
      leadOptions: {
        deadline: number | null;
        canOvershoot: boolean;
        trial: ((o: object) => Promise<void>) | null;
        isPointerMoved?: boolean;
      },
    ) => {
      log.push('approach');
      leadFlags.push(leadOptions.isPointerMoved);
      const cost = leadCost();
      if (options.isApproachHanging === true) {
        return new Promise<never>(() => undefined);
      }
      if (options.shouldApproachThrow === true) {
        return Promise.reject(new Error('approach failed'));
      }
      approachOptions.push({
        deadline: leadOptions.deadline,
        canOvershoot: leadOptions.canOvershoot,
      });
      return cost.then(() => ({
        position: options.position === undefined ? POSITION : options.position,
      }));
    },
    rest: (_locator: unknown, deadline: number | null) => {
      log.push('rest');
      restDeadlines.push(deadline);
      return Promise.resolve();
    },
    carry: (_locator: unknown, carryOption: { deadline: number | null }) => {
      log.push('carry');
      carryOptions.push({ deadline: carryOption.deadline });
      return Promise.resolve(
        options.dropPosition === undefined
          ? DROP_POSITION
          : options.dropPosition,
      );
    },
  };
  const typing = {
    lead: (
      _locator: unknown,
      leadOptions: {
        deadline: number | null;
        isFocused: boolean;
        arm: () => void;
      },
    ) => {
      log.push(
        `typing.lead:${String(leadOptions.deadline)}:${String(leadOptions.isFocused)}`,
      );
      leadOptions.arm();
      return leadCost();
    },
    finish: (_locator: unknown, value: string) => {
      log.push(`typing.finish:${value}`);
      return Promise.resolve();
    },
  };
  const wheeling = {
    lead: (
      ...call: [unknown, unknown, { deadline: number | null; goal: unknown }]
    ) => {
      const [, , leadOptions] = call;
      log.push(
        `wheel.lead:${String(leadOptions.deadline)}:${JSON.stringify(leadOptions.goal)}`,
      );
      return leadCost();
    },
    finish: (_page: unknown, _chain: unknown, position: unknown) => {
      log.push(`wheel.finish:${JSON.stringify(position)}`);
      return Promise.resolve();
    },
  };
  const input = createInput({
    pointing,
    typing,
    wheeling,
    timing: {
      isHuman: options.isHuman === true,
      inputRandom: (ordinal, purpose) => {
        ordinals.push(`${String(ordinal)}:${purpose}`);
        return seededRandom(ordinal + 1);
      },
      advanceLegacyKeyDraws: (count) => log.push(`legacy:${String(count)}`),
    },
    hovering: {
      hover: (target, position) => {
        log.push(`hovering.hover:${JSON.stringify(position)}`);
        return Promise.resolve();
      },
    },
    settling: { arm: () => log.push('arm') },
    failing: {
      guard: options.guard ?? ((promise) => promise),
      isFailed: options.isFailed ?? (() => false),
    },
    deadlineFor: (offsetMs) => START_MS + offsetMs,
    timeout: clock.sleep,
    now: clock.now,
  });
  return {
    clock,
    stamps,
    input,
    log,
    ordinals,
    approachOptions,
    carryOptions,
    restDeadlines,
    leadFlags,
    calls,
    locator,
    page,
  };
}

type Subject = ReturnType<typeof rig>;

async function run(
  plan: InputPlan,
  deadline: number | null = 100,
): Promise<void> {
  plan.setArming(true);
  await plan.lead(deadline);
  await plan.perform();
}

describe('src/script-generation/domain/input-prelude.ts', () => {
  describe('a click', () => {
    it('approaches, arms once right before the click and clicks at the position with its options', async () => {
      const subject = rig();
      const button = subject.locator('button');

      await run(
        subject.input.click(button, { button: 'right', modifiers: ['Alt'] }),
      );

      expect(subject.log).toStrictEqual(['approach', 'arm', 'button.click']);
      expect(subject.calls.at(-1)).toStrictEqual({
        name: 'button.click',
        args: [{ button: 'right', modifiers: ['Alt'], position: POSITION }],
      });
    });

    it('clicks as it always did when the approach gave no position', async () => {
      const subject = rig({ position: null });

      await run(subject.input.click(subject.locator('button')));

      expect(subject.calls.at(-1)).toStrictEqual({
        name: 'button.click',
        args: [{}],
      });
    });

    it('does not arm when the step is a follow-up or passive', async () => {
      const subject = rig();
      const plan = subject.input.click(subject.locator('button'));
      plan.setArming(false);

      await plan.lead(100);
      await plan.perform();

      expect(subject.log).not.toContain('arm');
    });

    it('arms exactly once even when perform runs after a lead that already armed', async () => {
      const subject = rig();
      const plan = subject.input.fill(subject.locator('field'), 'x');
      plan.setArming(true);

      await plan.lead(100);
      await plan.perform();

      expect(subject.log.filter((entry) => entry === 'arm')).toHaveLength(1);
    });

    it('gives the approach the deadline it was handed and lets it overshoot', async () => {
      const subject = rig();

      await run(subject.input.click(subject.locator('button')), 4321);

      expect(subject.approachOptions).toStrictEqual([
        { deadline: 4321, canOvershoot: true },
      ]);
    });
  });

  describe('dblclick, check, hover and select', () => {
    it('double clicks at the position with its modifiers', async () => {
      const subject = rig();

      await run(
        subject.input.dblclick(subject.locator('row'), {
          modifiers: ['Shift'],
        }),
      );

      expect(subject.calls.at(-1)).toStrictEqual({
        name: 'row.dblclick',
        args: [{ modifiers: ['Shift'], position: POSITION }],
      });
      expect(subject.log.slice(0, 2)).toStrictEqual(['approach', 'arm']);
    });

    it('sets the checkbox at the position and keeps the wanted state', async () => {
      const subject = rig();

      await run(subject.input.check(subject.locator('box'), false));

      expect(subject.calls.at(-1)).toStrictEqual({
        name: 'box.setChecked',
        args: [false, { position: POSITION }],
      });
    });

    it('hovers through the best-effort helper at the position, and never arms', async () => {
      const subject = rig();
      const plan = subject.input.hover(subject.locator('menu'));
      plan.setArming(false);

      await plan.lead(100);
      await plan.perform();

      expect(subject.log).toStrictEqual([
        'approach',
        `hovering.hover:${JSON.stringify(POSITION)}`,
      ]);
    });

    it('hovers plainly when the approach gave no position', async () => {
      const subject = rig({ position: null });

      await run(subject.input.hover(subject.locator('menu')));

      expect(subject.log).toContain('hovering.hover:null');
    });

    it('tells the approach that a select sends no mouse event, and that every other action does', async () => {
      const select = rig();
      await run(select.input.select(select.locator('size'), ['m']));
      const click = rig();
      await run(click.input.click(click.locator('save')));

      expect(select.leadFlags).toStrictEqual([false]);
      expect(click.leadFlags).toStrictEqual([true]);
    });

    it('selects the options with no position and no click, after the approach', async () => {
      const subject = rig();

      await run(subject.input.select(subject.locator('size'), ['m', 'l']));

      expect(subject.calls.at(-1)).toStrictEqual({
        name: 'size.selectOption',
        args: [['m', 'l']],
      });
      expect(subject.log).toStrictEqual([
        'approach',
        'arm',
        'size.selectOption',
      ]);
    });
  });

  describe('a fill', () => {
    it('hands the rhythm to typing with the deadline, and finishes with the exact value', async () => {
      const subject = rig();
      const plan = subject.input.fill(subject.locator('field'), 'hola', {
        isFocused: true,
      });
      plan.setArming(true);

      await plan.lead(777);
      await plan.perform();

      expect(subject.log).toStrictEqual([
        'typing.lead:777:true',
        'arm',
        'typing.finish:hola',
      ]);
    });

    it('arms before the closing fill when typing did not run', async () => {
      const subject = rig();
      const plan = subject.input.fill(subject.locator('field'), 'x');
      plan.setArming(true);

      await plan.perform();

      expect(subject.log.slice(-2)).toStrictEqual(['arm', 'typing.finish:x']);
    });

    it('advances the legacy stream by one draw per code point in human mode only', async () => {
      const human = rig({ isHuman: true });
      await human.input.fill(human.locator('field'), 'x😀y').perform();
      expect(human.log).toContain('legacy:3');

      const recorded = rig();
      await recorded.input.fill(recorded.locator('field'), 'xyz').perform();
      expect(recorded.log.some((entry) => entry.startsWith('legacy'))).toBe(
        false,
      );
    });
  });

  describe('a scroll', () => {
    it('hands the position to the wheel and always finishes with the exact scrollTo', async () => {
      const subject = rig();
      const plan = subject.input.scroll({ page: true }, [], [0, 640]);
      plan.setArming(false);

      await plan.lead(900);
      await plan.perform();

      expect(subject.log).toStrictEqual([
        'wheel.lead:900:[0,640]',
        'wheel.finish:[0,640]',
      ]);
    });
  });

  describe('modes', () => {
    it('runs the lead in perform without a deadline in human mode, when it has not run', async () => {
      const subject = rig({ isHuman: true });
      const plan = subject.input.click(subject.locator('button'));
      plan.setArming(true);

      await plan.perform();

      expect(subject.approachOptions).toStrictEqual([
        { deadline: null, canOvershoot: true },
      ]);
      expect(subject.log).toStrictEqual(['approach', 'arm', 'button.click']);
    });

    it('does not run the lead twice when it already ran', async () => {
      const subject = rig();
      const plan = subject.input.click(subject.locator('button'));
      plan.setArming(true);

      await plan.lead(100);
      await plan.perform();

      expect(subject.log.filter((entry) => entry === 'approach')).toHaveLength(
        1,
      );
    });

    it('acts without an approach when perform runs in recorded mode without a lead', async () => {
      const subject = rig();
      const plan = subject.input.click(subject.locator('button'));

      await plan.perform();

      expect(subject.log).toStrictEqual(['button.click']);
    });
  });

  describe('the random streams', () => {
    it('numbers plans in the order they are made and names the purpose', async () => {
      const subject = rig();
      const first = subject.input.click(subject.locator('a'));
      const second = subject.input.fill(subject.locator('b'), 'x');
      subject.input.scroll({}, [], [0, 1]);
      first.setArming(false);
      await first.lead(1);
      await second.lead(1);

      expect(subject.ordinals).toStrictEqual([
        '0:APPROACH',
        '1:TYPING',
        '1:APPROACH',
      ]);
    });
  });

  describe('the numbering of plans', () => {
    it('keeps the number a plan got when it was made, whatever order the plans lead in', async () => {
      const subject = rig();
      const first = subject.input.click(subject.locator('a'));
      const second = subject.input.fill(subject.locator('b'), 'x');
      await second.lead(1);
      await first.lead(1);

      expect(subject.ordinals).toStrictEqual([
        '1:TYPING',
        '1:APPROACH',
        '0:APPROACH',
      ]);
    });
  });

  describe('a drag', () => {
    it('approaches the source, then holds the button for the carry and releases it on the drop', async () => {
      const subject = rig();
      const source = subject.locator('source');
      const drop = subject.locator('drop');

      await run(subject.input.drag(source, drop, { nextOffsetMs: 3000 }));

      expect(subject.log).toStrictEqual([
        'approach',
        'source.hover',
        'arm',
        'down',
        'carry',
        'drop.hover',
        'up',
      ]);
      expect(
        subject.calls.filter(
          (call) =>
            'name' in call &&
            (call.name === 'source.hover' || call.name === 'drop.hover'),
        ),
      ).toStrictEqual([
        { name: 'source.hover', args: [{ position: POSITION }] },
        { name: 'drop.hover', args: [{ position: DROP_POSITION }] },
      ]);
    });

    it('bounds the carry by the next step and not at all in human mode or for the last step', async () => {
      const recorded = rig();
      await run(
        recorded.input.drag(recorded.locator('s'), recorded.locator('d'), {
          nextOffsetMs: 3000,
        }),
      );
      expect(recorded.carryOptions).toStrictEqual([
        { deadline: START_MS + 3000 - CARRY_END_MARGIN_MS },
      ]);

      const last = rig();
      await run(
        last.input.drag(last.locator('s'), last.locator('d'), {
          nextOffsetMs: null,
        }),
      );
      expect(last.carryOptions).toStrictEqual([{ deadline: null }]);

      const human = rig({ isHuman: true });
      await run(
        human.input.drag(human.locator('s'), human.locator('d'), {
          nextOffsetMs: 3000,
        }),
        null,
      );
      expect(human.carryOptions).toStrictEqual([{ deadline: null }]);
    });

    it('releases the button when the drop cannot be reached, and keeps the error', async () => {
      const subject = rig({ failsOn: 'drop.hover' });

      await expect(
        run(
          subject.input.drag(
            subject.locator('source'),
            subject.locator('drop'),
          ),
        ),
      ).rejects.toThrow('drop.hover failed');

      expect(subject.log.at(-1)).toBe('up');
    });

    it('drags as it always did, with dragTo, when the approach gave no position', async () => {
      const subject = rig({ position: null });

      await run(
        subject.input.drag(subject.locator('source'), subject.locator('drop')),
      );

      expect(subject.log).toStrictEqual([
        'approach',
        'arm',
        'source.dragTo',
        'rest',
      ]);
      expect(subject.calls.at(-1)).toMatchObject({ name: 'source.dragTo' });
    });

    it('bounds the bookkeeping after a plain drag by the next step, as the carry is, and not in human mode or for the last step', async () => {
      const plainDrag = (
        subject: Subject,
        nextOffsetMs: number | null,
      ): ReturnType<Subject['input']['drag']> =>
        subject.input.drag(subject.locator('s'), subject.locator('d'), {
          nextOffsetMs,
        });
      const recorded = rig({ position: null });
      await run(plainDrag(recorded, 3000));
      const last = rig({ position: null });
      await run(plainDrag(last, null));
      const human = rig({ position: null, isHuman: true });
      await run(plainDrag(human, 3000), null);

      expect(recorded.restDeadlines).toStrictEqual([
        START_MS + 3000 - CARRY_END_MARGIN_MS,
      ]);
      expect(last.restDeadlines).toStrictEqual([null]);
      expect(human.restDeadlines).toStrictEqual([null]);
    });

    it('hovers the drop plainly when the carry gave no position', async () => {
      const subject = rig({ dropPosition: null });

      await run(
        subject.input.drag(subject.locator('source'), subject.locator('drop')),
      );

      expect(subject.calls.at(-1)).toStrictEqual({
        name: 'drop.hover',
        args: [],
      });
      expect(subject.log.at(-1)).toBe('up');
    });
  });

  describe('a recorded lead that runs past its window', () => {
    const leadKinds = [
      [
        'click',
        (subject: Subject) => subject.input.click(subject.locator('button')),
      ],
      [
        'fill',
        (subject: Subject) => subject.input.fill(subject.locator('field'), 'x'),
      ],
      ['scroll', (subject: Subject) => subject.input.scroll({}, [], [0, 100])],
    ] as const;
    const windowEndMs = 100;

    it.each(leadKinds)(
      'stops the %s step waiting for it at the deadline plus the end margin',
      async (_kind, plan) => {
        const subject = rig({ leadCostMs: Infinity });

        await subject.clock.run(plan(subject).lead(windowEndMs));

        expect(subject.clock.now()).toBe(windowEndMs + LEAD_END_MARGIN_MS);
      },
    );

    it.each(leadKinds)(
      'does not cut a %s lead short that ends in time',
      async (_kind, plan) => {
        const subject = rig({ leadCostMs: windowEndMs - 40 });

        await subject.clock.run(plan(subject).lead(windowEndMs));

        expect(subject.clock.now()).toBe(windowEndMs - 40);
      },
    );

    it('lets perform wait for what is left of the lead before it acts', async () => {
      const subject = rig({ leadCostMs: FAR_MS });
      const plan = subject.input.click(subject.locator('button'));
      plan.setArming(true);
      await subject.clock.run(plan.lead(windowEndMs));

      await subject.clock.run(plan.perform());

      expect(subject.stamps.get('button.click')).toBe(FAR_MS);
    });

    it('swallows the failure of a lead that nobody waits for any more', async () => {
      const subject = rig({ leadCostMs: FAR_MS, shouldApproachThrow: true });
      const plan = subject.input.click(subject.locator('button'));
      await subject.clock.run(plan.lead(windowEndMs));

      await expect(subject.clock.run(plan.perform())).resolves.toBeUndefined();
    });

    it('waits for the whole lead in human mode, where there is no window', async () => {
      const subject = rig({ isHuman: true, leadCostMs: FAR_MS });
      const plan = subject.input.click(subject.locator('button'));

      await subject.clock.run(plan.perform());

      expect(subject.stamps.get('button.click')).toBe(FAR_MS);
    });
  });

  describe('a failure of the replay while the rest of a cut lead runs', () => {
    const cutKinds = [
      [
        'click',
        (subject: Subject) => subject.input.click(subject.locator('button')),
      ],
      [
        'fill',
        (subject: Subject) => subject.input.fill(subject.locator('field'), 'x'),
      ],
      ['scroll', (subject: Subject) => subject.input.scroll({}, [], [0, 100])],
      [
        'drag',
        (subject: Subject) =>
          subject.input.drag(
            subject.locator('source'),
            subject.locator('drop'),
            {
              nextOffsetMs: FAR_MS,
            },
          ),
      ],
    ] as const;
    const windowEndMs = 100;
    const failureAtMs = 300;

    it.each(cutKinds)(
      'ends the %s step with that failure, and nothing is armed or sent after it',
      async (_kind, makePlan) => {
        const failure = new Error('blocked');
        const signal = failureSignal();
        const subject = rig({
          leadCostMs: FAR_MS,
          guard: signal.guard,
          isFailed: signal.isFailed,
        });
        const plan = makePlan(subject);
        plan.setArming(true);
        await subject.clock.run(plan.lead(windowEndMs));
        let callsBeforeFailure = Number.NaN;
        void subject.clock.sleep(failureAtMs - subject.clock.now()).then(() => {
          callsBeforeFailure = subject.log.length;
          signal.fail(failure);
        });

        await expect(subject.clock.run(plan.perform())).rejects.toBe(failure);
        expect(subject.log.slice(callsBeforeFailure)).toStrictEqual([]);
      },
    );

    it('still acts after a cut lead that ended before the replay failed', async () => {
      const signal = failureSignal();
      const subject = rig({
        leadCostMs: 200,
        guard: signal.guard,
        isFailed: signal.isFailed,
      });
      const plan = subject.input.click(subject.locator('button'));
      plan.setArming(true);
      await subject.clock.run(plan.lead(windowEndMs));

      await subject.clock.run(plan.perform());

      expect(subject.log).toStrictEqual(['approach', 'arm', 'button.click']);
      expect(subject.stamps.get('button.click')).toBe(200);
    });
  });

  describe('a failure of the replay', () => {
    it('aborts perform at once with the failure and is not swallowed in the lead', async () => {
      const failure = new Error('blocked');
      const subject = rig({
        guard: (promise) => promise.then(() => Promise.reject(failure)),
        isFailed: () => true,
      });
      const plan = subject.input.click(subject.locator('button'));

      await expect(plan.perform()).rejects.toBe(failure);
    });

    it('swallows an error of the approach while the replay is healthy, and acts plainly', async () => {
      const subject = rig({ shouldApproachThrow: true });
      const plan = subject.input.click(subject.locator('button'));
      plan.setArming(true);

      await expect(plan.lead(100)).resolves.toBeUndefined();
      await plan.perform();

      expect(subject.calls.at(-1)).toStrictEqual({
        name: 'button.click',
        args: [{}],
      });
    });

    it('ends a lead at once when the replay fails while a part of it is stuck', async () => {
      const failure = new Error('blocked');
      const signal = Promise.reject(failure);
      signal.catch(() => undefined);
      const subject = rig({
        isApproachHanging: true,
        isFailed: () => true,
        guard: (promise) => Promise.race([promise, signal]),
      });
      const plan = subject.input.click(subject.locator('button'));

      await expect(plan.lead(100)).rejects.toBe(failure);
    });

    it('rethrows an error of the approach once the replay has failed', async () => {
      const subject = rig({ shouldApproachThrow: true, isFailed: () => true });
      const plan = subject.input.click(subject.locator('button'));

      await expect(plan.lead(100)).rejects.toThrow('approach failed');
    });
  });

  it('keeps the passwords out of every call the plan makes to its parts', async () => {
    const secret = 's3cret-Value';
    const subject = rig();
    const plan = subject.input.fill(subject.locator('field'), secret);
    plan.setArming(true);

    await plan.lead(100);
    await plan.perform();

    expect(subject.log.filter((entry) => entry.includes(secret))).toStrictEqual(
      [`typing.finish:${secret}`],
    );
  });
});
