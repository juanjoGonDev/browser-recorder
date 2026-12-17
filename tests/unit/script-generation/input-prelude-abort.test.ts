import { describe, expect, it } from 'vitest';

import {
  FAR_MS,
  LEAD_LEFTOVER_MAX_MS,
  rig,
} from '../../support/input-prelude-rig.ts';

describe('src/script-generation/domain/input-prelude.ts', () => {
  describe('the signal of a lead', () => {
    const windowEndMs = 100;

    it('stays clear while the step still waits for the lead', async () => {
      const subject = rig({ leadCostMs: FAR_MS });
      const plan = subject.input.click(subject.locator('button'));

      await subject.clock.run(plan.lead(windowEndMs));

      expect(subject.signals.map((signal) => signal.isStopped)).toStrictEqual([
        false,
      ]);
    });

    it('is set once the leftover bound passed and the step acts', async () => {
      const subject = rig({ leadCostMs: FAR_MS });
      const plan = subject.input.click(subject.locator('button'));
      await subject.clock.run(plan.lead(windowEndMs));

      await subject.clock.run(plan.perform());

      expect(subject.signals.map((signal) => signal.isStopped)).toStrictEqual([
        true,
      ]);
    });

    it('is set before a click that waits for a leftover that ends in time', async () => {
      const subject = rig({
        leadCostMs: windowEndMs + LEAD_LEFTOVER_MAX_MS - 50,
      });
      const plan = subject.input.click(subject.locator('button'));
      await subject.clock.run(plan.lead(windowEndMs));

      await subject.clock.run(plan.perform());

      expect(subject.signals.map((signal) => signal.isStopped)).toStrictEqual([
        true,
      ]);
    });

    it('is set when the replay failed while perform waited', async () => {
      const failure = new Error('blocked');
      const subject = rig({
        leadCostMs: FAR_MS,
        isFailed: () => true,
        guard: (promise) => promise.then(() => Promise.reject(failure)),
      });
      const plan = subject.input.click(subject.locator('button'));
      await subject.clock.run(plan.lead(windowEndMs));

      await expect(subject.clock.run(plan.perform())).rejects.toBe(failure);

      expect(subject.signals[0]?.isStopped).toBe(true);
    });
  });
});
