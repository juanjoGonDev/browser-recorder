import { describe, expect, it } from 'vitest';
import type {
  CommandOutcome,
  CommandRequest,
  CommandRunner,
} from '../../../src/certificate-vault/adapters/command-runner.ts';
import { createChildCertificateInspector } from '../../../src/certificate-vault/adapters/child-certificate-inspector.ts';
import { INSPECTOR_SOURCE } from '../../../src/certificate-vault/adapters/inspector-source.ts';

const PFX = 'c2VjcmV0LXBmeC1ieXRlcw==';
const PASSWORD = 'very-secret-password';
const okLine = JSON.stringify({
  kind: 'ok',
  subject: 'CN=A',
  issuer: 'CN=CA',
  validFrom: '2026-01-01T00:00:00.000Z',
  validTo: '2027-01-01T00:00:00.000Z',
  fingerprint256: 'AA',
});

function fakeRunner(outcome: CommandOutcome): CommandRunner & {
  readonly requests: CommandRequest[];
} {
  const requests: CommandRequest[] = [];
  return {
    requests,
    run(request) {
      requests.push(request);
      return Promise.resolve(outcome);
    },
  };
}

const exited = (stdout: string, exitCode = 0): CommandOutcome => ({
  kind: 'exited',
  exitCode,
  stdout,
  stderr: '',
});

const environment = {
  PATH: '/usr/bin',
  HOME: '/home/me',
  NODE_OPTIONS: '--require ./evil.js',
  DEBUG: 'pw:channel',
  DEBUG_FILE: '/tmp/debug.log',
};

const inspectorOver = (runner: CommandRunner) =>
  createChildCertificateInspector({
    runner,
    execPath: '/usr/local/bin/node',
    environment,
  });

describe('src/certificate-vault/adapters/child-certificate-inspector.ts', () => {
  it('runs node with the legacy provider flag and the inspector source as argv', async () => {
    const runner = fakeRunner(exited(okLine));

    await inspectorOver(runner).inspect(PFX, PASSWORD);

    expect(runner.requests.at(0)?.command).toBe('/usr/local/bin/node');
    expect(runner.requests.at(0)?.args).toEqual([
      '--openssl-legacy-provider',
      '-e',
      INSPECTOR_SOURCE,
    ]);
    expect(runner.requests.at(0)?.timeoutMs).toBe(15_000);
  });

  it('drops NODE_OPTIONS, DEBUG and DEBUG_FILE and keeps the rest of the environment', async () => {
    const runner = fakeRunner(exited(okLine));

    await inspectorOver(runner).inspect(PFX, PASSWORD);

    expect(runner.requests.at(0)?.env).toEqual({
      PATH: '/usr/bin',
      HOME: '/home/me',
    });
  });

  it('drops the three variables whatever their letter case', async () => {
    const runner = fakeRunner(exited(okLine));
    const inspector = createChildCertificateInspector({
      runner,
      execPath: '/usr/local/bin/node',
      environment: Object.fromEntries([
        ['PATH', '/usr/bin'],
        ['node_options', '--require ./evil.js'],
        ['Debug', 'pw:*'],
        ['debug_file', '/tmp/x'],
        ['NODE_OPTIONS_EXTRA', 'kept'],
      ]),
    });

    await inspector.inspect(PFX, PASSWORD);

    expect(runner.requests.at(0)?.env).toEqual({
      PATH: '/usr/bin',
      NODE_OPTIONS_EXTRA: 'kept',
    });
  });

  it('sends the pfx and password on stdin only', async () => {
    const runner = fakeRunner(exited(okLine));

    await inspectorOver(runner).inspect(PFX, PASSWORD);

    const request = runner.requests.at(0);
    expect(JSON.parse(request?.stdin ?? '')).toEqual({
      pfx: PFX,
      passphrase: PASSWORD,
    });
    const visible = JSON.stringify([
      request?.command,
      request?.args,
      request?.env,
    ]);
    expect(visible).not.toContain(PASSWORD);
    expect(visible).not.toContain(PFX);
  });

  it('returns the parsed certificate', async () => {
    const result = await inspectorOver(fakeRunner(exited(okLine))).inspect(
      PFX,
      PASSWORD,
    );

    expect(result).toMatchObject({ kind: 'ok', fingerprint256: 'AA' });
  });

  it('passes the child classification of a failure through', async () => {
    const runner = fakeRunner(exited('{"kind":"wrong-password"}\n'));

    expect(await inspectorOver(runner).inspect(PFX, PASSWORD)).toEqual({
      kind: 'wrong-password',
    });
  });

  it('treats a crash, a timeout, a missing node and garbage as not-a-certificate', async () => {
    const failure = { kind: 'not-a-certificate' };
    const outcomes: CommandOutcome[] = [
      exited('', 1),
      exited('boom'),
      { kind: 'timed-out' },
      { kind: 'missing' },
    ];

    for (const outcome of outcomes) {
      expect(
        await inspectorOver(fakeRunner(outcome)).inspect(PFX, PASSWORD),
      ).toEqual(failure);
    }
  });

  it('can run without the legacy flag to model a Node that lacks it', async () => {
    const runner = fakeRunner(exited(okLine));
    const inspector = createChildCertificateInspector({
      runner,
      execPath: 'node',
      environment: {},
      nodeArgs: [],
    });

    await inspector.inspect(PFX, PASSWORD);

    expect(runner.requests.at(0)?.args).toEqual(['-e', INSPECTOR_SOURCE]);
  });
});
