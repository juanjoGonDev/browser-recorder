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

function rig(env: Record<string, string> = {}): Rig {
  const lines: string[] = [];
  const events: string[] = [];
  const skipped = new Set<number>();
  const options: ObserveOptions = {
    env,
    sleep: (ms) => {
      events.push(`sleep ${String(ms)}`);
      return Promise.resolve();
    },
    skipped,
    print: (line) => lines.push(line),
    pause: () => events.push('pause'),
    guard: (work) => work,
    rewind: (ms) => events.push(`rewind ${String(ms)}`),
    setStep: (step) => events.push(`step ${String(step)}`),
    pauseForHuman: (step) => {
      events.push(`human ${String(step)}`);
      lines.push(`::pause ${String(step)}`);
      lines.push(`::resume ${String(step)}`);
      return Promise.resolve();
    },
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

  it('stops before the body when the expected retry state does not hold', async () => {
    const { options, events } = rig();
    const retryState = () => Promise.resolve<Result>('fails');

    await expect(
      runtime.createRepeating(options).repeat(
        spec({ retryWindowMs: 0 }),
        holdsAt(99, events),
        () => {
          events.push('body');
          return Promise.resolve();
        },
        retryState,
      ),
    ).rejects.toThrow('retry condition');
    expect(events).not.toContain('body');
  });

  it('pauses managed replay for human review when the retry state is unexpected', async () => {
    const { options, lines, events, skipped } = rig({
      BROWSER_RECORDER_MCP_PAUSE_ON_MATCH: '1',
    });
    const retryState = () => Promise.resolve<Result>('fails');

    await runtime.createRepeating(options).repeat(
      spec({ retryWindowMs: 0 }),
      holdsAt(99, events),
      () => {
        events.push('body');
        return Promise.resolve();
      },
      retryState,
    );

    expect(lines).toEqual(['::skip 5 6', '::pause 4', '::resume 4']);
    expect([...skipped]).toEqual([5, 6]);
    expect(events).toContain('human 4');
    expect(events).not.toContain('body');
  });

  it('runs a retry body only when the expected retry state holds', async () => {
    const { options, events } = rig();
    const retryState = () => Promise.resolve<Result>('holds');

    await runtime.createRepeating(options).repeat(
      spec({ maxIterations: 2, retryWindowMs: 0 }),
      holdsAt(3, events),
      () => {
        events.push('body');
        return Promise.resolve();
      },
      retryState,
    );

    expect(events.filter((event) => event === 'body')).toHaveLength(2);
  });

  it('shares the managed repeat-body budget across repeat steps', async () => {
    const { options, events } = rig({
      BROWSER_RECORDER_MCP_MAX_REPEAT_BODIES: '1',
    });
    const repeating = runtime.createRepeating(options);
    const body = () => {
      events.push('body');
      return Promise.resolve();
    };

    await repeating.repeat(
      spec({ maxIterations: 2 }),
      holdsAt(2, events),
      body,
    );
    await expect(
      repeating.repeat(
        spec({ step: 7, maxIterations: 2 }),
        holdsAt(99, events),
        body,
      ),
    ).rejects.toThrow('Repeated 1 times');
    expect(events.filter((event) => event === 'body')).toHaveLength(1);
  });

  it('waits the configured minimum interval before another retry body', async () => {
    const { options, events } = rig({
      BROWSER_RECORDER_MCP_MIN_REPEAT_INTERVAL_MS: '60000',
    });
    const retryState = () => Promise.resolve<Result>('holds');

    await expect(
      runtime.createRepeating(options).repeat(
        spec({ maxIterations: 2, retryWindowMs: 0 }),
        holdsAt(99, events),
        () => {
          events.push('body');
          return Promise.resolve();
        },
        retryState,
      ),
    ).rejects.toBeInstanceOf(runtime.notFoundError);
    expect(
      events.some((event) => {
        const [name, milliseconds] = event.split(' ');
        return name === 'sleep' && Number(milliseconds) >= 59_000;
      }),
    ).toBe(true);
    expect(events.filter((event) => event === 'body')).toHaveLength(2);
  });

  it('pauses and reports a matched repeat for a managed human handoff', async () => {
    const { options, lines, events } = rig({
      BROWSER_RECORDER_MCP_PAUSE_ON_MATCH: '1',
    });
    const controlled: ObserveOptions = {
      ...options,
      pauseForHuman: (step) => {
        events.push(`human ${String(step)}`);
        lines.push(`::pause ${String(step)}`);
        lines.push(`::resume ${String(step)}`);
        return Promise.resolve();
      },
    };

    await runtime
      .createRepeating(controlled)
      .repeat(spec(), holdsAt(1, events), () => Promise.resolve());

    expect(lines).toEqual(['::skip 5 6', '::pause 4', '::resume 4']);
    expect(events).toContain('human 4');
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
