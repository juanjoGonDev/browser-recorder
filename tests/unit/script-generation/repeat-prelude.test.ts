import { describe, expect, it } from 'vitest';

import {
  loadScanPrelude,
  type ObserveOptions,
  type RepeatSpec,
  type Result,
} from '../../support/load-scan-prelude.ts';

const runtime = loadScanPrelude();
const OPEN_PAGE = {
  isClosed: () => false,
  waitForLoadState: () => Promise.resolve(),
};

interface Rig {
  readonly lines: string[];
  readonly events: string[];
  readonly skipped: Set<number>;
  readonly options: ObserveOptions;
}

function rig(): Rig {
  const lines: string[] = [];
  const events: string[] = [];
  const skipped = new Set<number>();
  const options: ObserveOptions = {
    env: {},
    sleep: () => Promise.resolve(),
    skipped,
    print: (line) => lines.push(line),
    pause: () => events.push('pause'),
    guard: (work) => work,
    rewind: (ms) => events.push(`rewind ${String(ms)}`),
    setStep: (step) => events.push(`step ${String(step)}`),
  };
  return { lines, events, skipped, options };
}

function spec(overrides: Partial<RepeatSpec> = {}): RepeatSpec {
  return {
    page: OPEN_PAGE,
    step: 4,
    body: [5, 6],
    startMs: 1800,
    maxIterations: 3,
    windowMs: 0,
    ifExhausted: 'fail',
    ...overrides,
  };
}

/** The condition holds from its `holdsAt`-th check on (1 is the first). */
function holdsAt(holdsAt: number, events: string[]) {
  let checks = 0;
  return () => {
    checks += 1;
    events.push(`check ${String(checks)}`);
    return Promise.resolve<Result>(checks >= holdsAt ? 'holds' : 'fails');
  };
}

describe('src/script-generation/domain/repeat-prelude.ts', () => {
  it('runs nothing and reports the body skipped when the condition already holds', async () => {
    const { options, lines, skipped, events } = rig();
    await runtime
      .createRepeating(options)
      .repeat(spec(), holdsAt(1, events), () => {
        events.push('body');
        return Promise.resolve();
      });
    expect(events).not.toContain('body');
    expect(lines).toEqual(['::skip 5 6']);
    expect([...skipped]).toEqual([5, 6]);
  });

  it('checks before every iteration and runs the body until the condition holds', async () => {
    const { options, lines, events } = rig();
    await runtime
      .createRepeating(options)
      .repeat(spec(), holdsAt(3, events), () => {
        events.push('body');
        return Promise.resolve();
      });
    expect(lines).toEqual(['::iter 4 1 5 6', '::iter 4 2 5 6']);
    expect(events.filter((event) => event !== 'pause')).toEqual([
      'check 1',
      'rewind 1800',
      'body',
      'check 2',
      'rewind 1800',
      'body',
      'check 3',
    ]);
  });

  it('keeps the checks out of the schedule clock', async () => {
    const { options, events } = rig();
    await runtime
      .createRepeating(options)
      .repeat(spec(), holdsAt(2, events), () => Promise.resolve());
    expect(events.filter((event) => event === 'pause')).toHaveLength(2);
  });

  it('fails with the not-found outcome after the last iteration and one last check', async () => {
    const { options, lines, events } = rig();
    const outcome = runtime
      .createRepeating(options)
      .repeat(spec({ maxIterations: 2 }), holdsAt(99, events), () => {
        events.push('body');
        return Promise.resolve();
      });
    await expect(outcome).rejects.toBeInstanceOf(runtime.notFoundError);
    await expect(outcome).rejects.toMatchObject({ exitCode: 3 });
    expect(events.filter((event) => event === 'body')).toHaveLength(2);
    expect(events.filter((event) => event.startsWith('check'))).toHaveLength(3);
    expect(lines).toContain('::none 4 exhausted');
    expect(events).toContain('step 4');
  });

  it('warns and goes on when exhausted with ifExhausted continue', async () => {
    const { options, lines, events } = rig();
    await runtime
      .createRepeating(options)
      .repeat(
        spec({ maxIterations: 1, ifExhausted: 'continue' }),
        holdsAt(99, events),
        () => Promise.resolve(),
      );
    expect(lines.at(-1)).toBe(
      '::warn "Step 4 repeated 1 times and the condition never held"',
    );
    expect(lines.some((line) => line.startsWith('::none'))).toBe(false);
  });

  it('lets a technical error of the condition end the run', async () => {
    const { options } = rig();
    const broken = () => Promise.reject(new Error('page gone'));
    await expect(
      runtime
        .createRepeating(options)
        .repeat(spec(), broken, () => Promise.resolve()),
    ).rejects.toThrow('page gone');
  });

  it('does not start another iteration once the body failed', async () => {
    const { options, lines, events } = rig();
    await expect(
      runtime
        .createRepeating(options)
        .repeat(spec(), holdsAt(99, events), () =>
          Promise.reject(new Error('click failed')),
        ),
    ).rejects.toThrow('click failed');
    expect(lines).toEqual(['::iter 4 1 5 6']);
  });
});
