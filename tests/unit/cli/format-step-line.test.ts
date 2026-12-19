import { describe, expect, it } from 'vitest';

import {
  formatElapsed,
  formatStepLine,
} from '../../../src/cli/domain/format-step-line.ts';

describe('src/cli/domain/format-step-line.ts', () => {
  it.each([
    [null, ''],
    [0, '0ms'],
    [999, '999ms'],
    [1000, '1.0s'],
    [1234, '1.2s'],
    [61_500, '61.5s'],
  ])('formats an elapsed time of %s as %j', (elapsedMs, text) => {
    expect(formatElapsed(elapsedMs)).toBe(text);
  });

  it('prints index, kind, target and elapsed time', () => {
    expect(
      formatStepLine({
        index: 2,
        total: 12,
        kind: 'click',
        target: 'Save button',
        elapsedMs: 1234,
      }),
    ).toBe('[3/12] click Save button (1.2s)');
  });

  it('ends with a note about a loop or a pick when there is one', () => {
    expect(
      formatStepLine({
        index: 1,
        total: 7,
        kind: 'repeat',
        target: 'until slots',
        elapsedMs: 1234,
        note: 'repeat 3/12',
      }),
    ).toBe('[2/7] repeat until slots (1.2s) repeat 3/12');
    expect(
      formatStepLine({
        index: 4,
        total: 7,
        kind: 'pick-first',
        target: 'slots',
        elapsedMs: null,
        note: 'picked 2 of 31',
      }),
    ).toBe('[5/7] pick-first slots picked 2 of 31');
  });

  it('leaves out an empty target and an unknown elapsed time', () => {
    expect(
      formatStepLine({
        index: 0,
        total: 4,
        kind: 'reload',
        target: '',
        elapsedMs: null,
      }),
    ).toBe('[1/4] reload');
    expect(
      formatStepLine({
        index: 3,
        total: 4,
        kind: 'reload',
        target: '',
        elapsedMs: 80,
      }),
    ).toBe('[4/4] reload (80ms)');
  });
});
