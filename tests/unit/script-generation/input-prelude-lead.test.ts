import { describe, expect, it } from 'vitest';

import { failureSignal } from '../../support/failure-signal.ts';
import {
  FAR_MS,
  LEAD_END_MARGIN_MS,
  LEAD_LEFTOVER_MAX_MS,
  rig,
} from '../../support/input-prelude-rig.ts';
import type { Subject } from '../../support/input-prelude-rig.ts';
describe('src/script-generation/domain/input-prelude.ts', () => {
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

    it.each([windowEndMs + 150, windowEndMs + LEAD_LEFTOVER_MAX_MS])(
      'lets perform wait for what is left of a lead that ends at %i ms before it acts',
      async (leadCostMs) => {
        const subject = rig({ leadCostMs });
        const plan = subject.input.click(subject.locator('button'));
        plan.setArming(true);
        await subject.clock.run(plan.lead(windowEndMs));

        await subject.clock.run(plan.perform());

        expect(subject.stamps.get('button.click')).toBe(leadCostMs);
      },
    );

    it('acts once the leftover bound passed, so a stuck lead never holds the next marker', async () => {
      const subject = rig({ leadCostMs: FAR_MS });
      const plan = subject.input.click(subject.locator('button'));
      plan.setArming(true);
      await subject.clock.run(plan.lead(windowEndMs));
      const performStartMs = subject.clock.now();

      await subject.clock.run(plan.perform());

      expect(subject.stamps.get('button.click')).toBe(
        performStartMs + LEAD_LEFTOVER_MAX_MS,
      );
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
});
