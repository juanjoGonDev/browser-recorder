import { describe, expect, it } from 'vitest';

import { POSITION, rig, run } from '../../support/input-prelude-rig.ts';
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

  describe('a fill that may take a native value', () => {
    function fillRig(native: string | null) {
      const subject = rig();
      const field = {
        ...subject.locator('field'),
        fill: (value: string) => {
          subject.log.push(`field.fill:${value}`);
          return Promise.resolve();
        },
      };
      const plan = subject.input.fill(field, 'text', {
        nativeValue: () => Promise.resolve(native),
      });
      return { subject, plan };
    }

    it('skips the typing lead and fills the native value after arming', async () => {
      const { subject, plan } = fillRig('2027-01-05');
      await run(plan);
      expect(subject.log).toStrictEqual(['arm', 'field.fill:2027-01-05']);
    });

    it('leads and types the text, on the deadline, when the field takes none', async () => {
      const { subject, plan } = fillRig(null);
      await run(plan, 321);
      expect(subject.log).toContain('typing.lead:321:false');
      expect(subject.log.at(-1)).toBe('typing.finish:text');
    });
  });

  describe('a fill whose native check fails', () => {
    const failure = new Error('no such field');

    function failingRig(onGuard: (promise: Promise<unknown>) => void) {
      const subject = rig({
        guard: (promise) => {
          onGuard(promise);
          return promise;
        },
      });
      const plan = subject.input.fill(subject.locator('field'), 'text', {
        nativeValue: () => Promise.reject(failure),
      });
      return { subject, plan };
    }

    it('fails through perform, as a missing element always did', async () => {
      const { plan } = failingRig(() => undefined);
      plan.setArming(true);
      await plan.lead(100);
      await expect(plan.perform()).rejects.toBe(failure);
    });

    it('does not fail the lead, so the lead never reports it', async () => {
      const rejected: unknown[] = [];
      const { subject, plan } = failingRig((promise) => {
        promise.catch((error: unknown) => rejected.push(error));
      });
      plan.setArming(true);
      await plan.lead(100);
      await Promise.resolve();
      expect(rejected).toStrictEqual([]);
      expect(subject.log).not.toContain('typing.lead:100:false');
    });

    it('leaves no unhandled rejection when only the lead runs', async () => {
      const unhandled: unknown[] = [];
      const listener = (reason: unknown) => unhandled.push(reason);
      process.on('unhandledRejection', listener);
      const { plan } = failingRig(() => undefined);
      plan.setArming(true);
      await plan.lead(100);
      await new Promise((resolve) => setImmediate(resolve));
      process.off('unhandledRejection', listener);
      expect(unhandled).toStrictEqual([]);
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
