import { describe, expect, it } from 'vitest';

import { dialogAskerOption } from '../../../src/composition/dialog-asker-option.ts';
import type { DialogAsker } from '../../../src/cli/application/ports/dialog-asker.ts';

const ASKER: DialogAsker = {
  ask: () => Promise.resolve(null),
  close: () => undefined,
};

function option(
  isStdinTty: boolean | undefined,
  isStdoutTty: boolean | undefined,
) {
  let created = 0;
  const result = dialogAskerOption(
    { stdin: { isTTY: isStdinTty }, stdout: { isTTY: isStdoutTty } },
    () => {
      created += 1;
      return ASKER;
    },
  );
  return { result, created: () => created };
}

describe('src/composition/dialog-asker-option.ts', () => {
  it('offers an asker when stdin and stdout are both terminals', () => {
    const { result, created } = option(true, true);
    expect(result).toStrictEqual({ dialogAsker: ASKER });
    expect(created()).toBe(1);
  });

  it.each([
    [false, true],
    [true, false],
    [undefined, undefined],
  ])(
    'offers none and builds none for stdin %s and stdout %s',
    (isStdinTty, isStdoutTty) => {
      const { result, created } = option(isStdinTty, isStdoutTty);
      expect(result).toStrictEqual({});
      expect(created()).toBe(0);
    },
  );
});
