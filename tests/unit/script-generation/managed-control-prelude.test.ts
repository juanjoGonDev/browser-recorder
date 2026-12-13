import { describe, expect, it } from 'vitest';

import { managedControlPrelude } from '../../../src/script-generation/domain/managed-control-prelude.ts';

interface ManagedControl {
  readonly deliver: (line: string) => boolean;
  readonly pauseForHuman: (step: number) => Promise<void>;
}

interface ControlOptions {
  readonly print: (line: string) => void;
  readonly deliverDialog: (line: string) => boolean;
}

function loadManagedControl(): (options: ControlOptions) => ManagedControl {
  // The prelude is source text for a generated script; evaluating it is the test.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    `${managedControlPrelude}\nreturn createManagedControl;`,
  ) as () => (options: ControlOptions) => ManagedControl;
  return factory();
}

describe('src/script-generation/domain/managed-control-prelude.ts', () => {
  it('resumes only the matching paused step and keeps dialog delivery intact', async () => {
    const lines: string[] = [];
    const dialogs: string[] = [];
    const createManagedControl = loadManagedControl();
    const control = createManagedControl({
      print: (line) => lines.push(line),
      deliverDialog: (line) => {
        dialogs.push(line);
        return true;
      },
    });
    let isResumed = false;
    const waiting = control.pauseForHuman(7).then(() => (isResumed = true));

    expect(lines).toEqual(['::pause 7']);
    expect(control.deliver('continue 8')).toBe(false);
    expect(isResumed).toBe(false);
    expect(dialogs).toEqual([]);
    expect(control.deliver('continue 7')).toBe(true);
    await waiting;

    expect(isResumed).toBe(true);
    expect(lines).toEqual(['::pause 7', '::resume 7']);
    expect(control.deliver('dialog 2 {}')).toBe(true);
    expect(dialogs).toEqual(['dialog 2 {}']);
  });
});
