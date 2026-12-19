import { describe, expect, it } from 'vitest';

import type { BlockError } from '../../support/load-block-prelude.ts';
import type { FailureSettings } from '../../support/load-failure-prelude.ts';
import { loadFailurePrelude } from '../../support/load-failure-prelude.ts';

const { createFailure, createSleeper } = loadFailurePrelude();

function rig(overrides: Partial<FailureSettings> = {}) {
  const events: string[] = [];
  const failure = createFailure({
    print: (line) => events.push(line),
    describeStep: () => 3,
    elapsed: () => 42,
    isOver: () => false,
    capture: () => {
      events.push('capture');
      return Promise.resolve();
    },
    close: () => {
      events.push('close');
      return Promise.resolve();
    },
    release: () => events.push('release'),
    markFailed: () => events.push('exit-code'),
    ...overrides,
  });
  return { failure, events };
}

function blockError(): BlockError {
  const error = new Error('Blocked by F5') as BlockError & {
    block: BlockError['block'];
  };
  error.block = {
    tab: 2,
    reason: 'signature',
    status: 200,
    vendor: 'F5',
    supportId: '123',
    url: 'https://h.test/login',
  };
  return error;
}

describe('src/script-generation/domain/failure-prelude.ts', () => {
  it('prints the first line of the message only, so a call log never leaves the script', async () => {
    const { failure, events } = rig();
    const log =
      'locator.fill: Timeout 800ms exceeded.\nCall log:\n  - fill("s3cret-Value")';

    await failure.fail(new Error(log));

    expect(events[0]).toBe('::error 3 "locator.fill: Timeout 800ms exceeded."');
    expect(events.join('\n')).not.toContain('s3cret');
  });

  it('prints the error marker, captures evidence, then closes and releases', async () => {
    const { failure, events } = rig();
    await failure.fail(new Error('boom "quoted"\nsecond'));
    expect(events).toStrictEqual([
      '::error 3 "boom \\"quoted\\""',
      'exit-code',
      'capture',
      'close',
      'release',
    ]);
  });

  it('prints the block marker before the error marker', async () => {
    const { failure, events } = rig();
    await failure.fail(blockError());
    expect(events[0]).toBe(
      '::block {"step":3,"tab":2,"reason":"signature","status":200,"vendor":"F5","supportId":"123","url":"https://h.test/login","ms":42}',
    );
    expect(events[1]).toBe('::error 3 "Blocked by F5"');
  });

  it('lets the first failure win and runs capture and close once', async () => {
    const { failure, events } = rig();
    const first = failure.fail(blockError());
    const second = failure.fail(new Error('Target closed'));
    await Promise.all([first, second]);
    expect(second).toBe(first);
    expect(events.filter((line) => line.startsWith('::error'))).toStrictEqual([
      '::error 3 "Blocked by F5"',
    ]);
    expect(events.filter((line) => line === 'capture')).toHaveLength(1);
    expect(events.filter((line) => line === 'close')).toHaveLength(1);
  });

  it('rejects a guarded wait at once, before evidence is done', async () => {
    const { failure } = rig({ capture: () => new Promise<void>(() => {}) });
    const wait = failure.guard(new Promise<void>(() => {}));
    void failure.fail(new Error('stop now'));
    await expect(wait).rejects.toThrow('stop now');
  });

  it('lets a guarded wait through while nothing failed', async () => {
    const { failure } = rig();
    await expect(failure.guard(Promise.resolve('value'))).resolves.toBe(
      'value',
    );
    expect(failure.isFailed()).toBe(false);
  });

  it('adds nothing after the run is over (done or abort)', async () => {
    const { failure, events } = rig({ isOver: () => true });
    await failure.fail(new Error('late'));
    expect(events).toStrictEqual([]);
    expect(failure.isFailed()).toBe(false);
  });

  it('still reports, closes and releases when evidence capture throws', async () => {
    const { failure, events } = rig({
      capture: () => Promise.reject(new Error('no disk')),
    });
    await failure.fail(new Error('real failure'));
    expect(events).toStrictEqual([
      '::error 3 "real failure"',
      'exit-code',
      'close',
      'release',
    ]);
  });

  it('cancels the timers of abandoned waits when it starts', async () => {
    const calls: string[] = [];
    const { failure } = rig({ cancelTimers: () => calls.push('cancelled') });
    await failure.fail(new Error('stop'));
    await failure.fail(new Error('again'));
    expect(calls).toStrictEqual(['cancelled']);
  });

  it('uses a dash for a failure before the first step', async () => {
    const { failure, events } = rig({ describeStep: () => null });
    await failure.fail('plain text');
    expect(events[0]).toBe('::error - "plain text"');
  });

  it('wakes a sleeper after its delay and never wakes it once cancelled', async () => {
    const sleeper = createSleeper();
    const woke: string[] = [];
    void sleeper.sleep(10).then(() => woke.push('short'));
    void sleeper.sleep(40).then(() => woke.push('cancelled-one'));
    await new Promise((resolve) => setTimeout(resolve, 25));
    sleeper.cancelAll();
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(woke).toStrictEqual(['short']);
  });
});
