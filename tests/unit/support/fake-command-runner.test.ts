import { describe, expect, it } from 'vitest';
import {
  createFakeCommandRunner,
  exited,
} from '../../support/fake-command-runner.ts';

const request = (command: string) => ({
  command,
  args: [],
  env: {},
  timeoutMs: 1,
});

describe('tests/support/fake-command-runner.ts', () => {
  it('records requests and answers in order, then answers missing', async () => {
    const runner = createFakeCommandRunner([
      exited('one'),
      (seen) => exited(seen.command),
    ]);

    expect(await runner.run(request('a'))).toEqual(exited('one'));
    expect(await runner.run(request('b'))).toEqual(exited('b'));
    expect(await runner.run(request('c'))).toEqual({ kind: 'missing' });
    expect(runner.requests.map((seen) => seen.command)).toEqual([
      'a',
      'b',
      'c',
    ]);
  });
});
