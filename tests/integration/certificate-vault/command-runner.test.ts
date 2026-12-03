import { describe, expect, it } from 'vitest';
import { createCommandRunner } from '../../../src/certificate-vault/adapters/command-runner.ts';

const runner = createCommandRunner();
const NODE = process.execPath;
const FAST_TIMEOUT_MS = 10_000;
const KILL_TIMEOUT_MS = 300;

const node = (source: string, ...rest: string[]) => ({
  command: NODE,
  args: ['-e', source, ...rest],
  env: {},
  timeoutMs: FAST_TIMEOUT_MS,
});

describe('src/certificate-vault/adapters/command-runner.ts', () => {
  it('writes stdin then closes it, and returns stdout and the exit code', async () => {
    const outcome = await runner.run({
      ...node(
        "let d='';process.stdin.on('data',c=>{d+=c});process.stdin.on('end',()=>{process.stdout.write(d.toUpperCase())})",
      ),
      stdin: 'hello stdin',
    });

    expect(outcome).toEqual({
      kind: 'exited',
      exitCode: 0,
      stdout: 'HELLO STDIN',
      stderr: '',
    });
  });

  it('reports a non-zero exit with its stderr', async () => {
    const outcome = await runner.run(
      node("process.stderr.write('bad');process.exit(3)"),
    );

    expect(outcome).toEqual({
      kind: 'exited',
      exitCode: 3,
      stdout: '',
      stderr: 'bad',
    });
  });

  it('kills a process that outlives the timeout', async () => {
    const outcome = await runner.run({
      ...node('setTimeout(()=>{},60000)'),
      timeoutMs: KILL_TIMEOUT_MS,
    });

    expect(outcome).toEqual({ kind: 'timed-out' });
  });

  it('reports a command that does not exist as missing', async () => {
    const outcome = await runner.run({
      command: '/definitely/not/a/command',
      args: [],
      env: {},
      timeoutMs: FAST_TIMEOUT_MS,
    });

    expect(outcome).toEqual({ kind: 'missing' });
  });

  it('does not use a shell: metacharacters stay literal in args and in the command', async () => {
    const hostile = '$(echo pwned); `id` | cat && echo "x"';

    const asArgument = await runner.run(
      node('process.stdout.write(process.argv[1])', hostile),
    );
    const asCommand = await runner.run({
      command: `${NODE} && echo pwned`,
      args: [],
      env: {},
      timeoutMs: FAST_TIMEOUT_MS,
    });

    expect(asArgument).toMatchObject({ kind: 'exited', stdout: hostile });
    expect(asCommand).toEqual({ kind: 'missing' });
  });

  it('caps each output stream at 64 KiB', async () => {
    const outcome = await runner.run(
      node(
        "process.stdout.write('a'.repeat(300000));process.stderr.write('b'.repeat(300000))",
      ),
    );

    expect(outcome.kind).toBe('exited');
    if (outcome.kind === 'exited') {
      expect(outcome.stdout).toHaveLength(65_536);
      expect(outcome.stderr).toHaveLength(65_536);
    }
  });

  it('gives the child only the explicit environment', async () => {
    process.env['CERT_RUNNER_PARENT_ONLY'] = 'leak';
    try {
      const outcome = await runner.run({
        ...node(
          'process.stdout.write(JSON.stringify([process.env.CERT_RUNNER_PARENT_ONLY??null,process.env.CERT_RUNNER_GIVEN??null]))',
        ),
        env: { CERT_RUNNER_GIVEN: 'yes' },
      });

      expect(outcome).toMatchObject({ stdout: '[null,"yes"]' });
    } finally {
      delete process.env['CERT_RUNNER_PARENT_ONLY'];
    }
  });

  it('survives a child that closes stdin without reading it', async () => {
    const outcome = await runner.run({
      ...node('process.exit(0)'),
      stdin: 'x'.repeat(1_000_000),
    });

    expect(outcome.kind).toBe('exited');
  });
});
