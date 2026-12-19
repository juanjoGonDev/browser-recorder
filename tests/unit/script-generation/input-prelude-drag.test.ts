import { describe, expect, it } from 'vitest';

import {
  CARRY_END_MARGIN_MS,
  DROP_POSITION,
  POSITION,
  START_MS,
  rig,
  run,
} from '../../support/input-prelude-rig.ts';
import type { Subject } from '../../support/input-prelude-rig.ts';
describe('src/script-generation/domain/input-prelude.ts', () => {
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
});
