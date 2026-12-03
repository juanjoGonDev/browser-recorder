import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createCommandRunner } from '../../../src/certificate-vault/adapters/command-runner.ts';
import { createNodeTlsLoadCheck } from '../../../src/certificate-vault/adapters/node-tls-load-check.ts';

const fixture = (name: string): string =>
  readFileSync(
    resolve(import.meta.dirname, '../../fixtures/certificates', name),
  ).toString('base64');

const adapterPath = resolve(
  import.meta.dirname,
  '../../../src/certificate-vault/adapters/node-tls-load-check.ts',
);

const isLegacyProviderEnabled =
  process.execArgv.includes('--openssl-legacy-provider') ||
  (process.env['NODE_OPTIONS'] ?? '').includes('--openssl-legacy-provider');

// Runs the check in a fresh Node so the legacy flag is under the test's control.
async function checkInChild(
  flags: readonly string[],
  file: string,
  passphrase: string,
): Promise<unknown> {
  const program = `import(${JSON.stringify(adapterPath)}).then((m) => { process.stdout.write(JSON.stringify(m.createNodeTlsLoadCheck().check(${JSON.stringify(fixture(file))}, ${JSON.stringify(passphrase)}))); });`;
  const outcome = await createCommandRunner().run({
    command: process.execPath,
    args: [
      ...flags,
      '--experimental-strip-types',
      '--no-warnings',
      '-e',
      program,
    ],
    env: { PATH: process.env['PATH'] ?? '' },
    timeoutMs: 20_000,
  });
  if (outcome.kind !== 'exited') throw new Error(outcome.kind);
  return JSON.parse(outcome.stdout) as unknown;
}

describe('src/certificate-vault/adapters/node-tls-load-check.ts', () => {
  it('accepts a modern container in this process', () => {
    expect(
      createNodeTlsLoadCheck().check(
        fixture('client-modern.p12'),
        'test-modern',
      ),
    ).toBeNull();
  });

  it('rejects garbage as legacy-provider-unavailable', () => {
    expect(
      createNodeTlsLoadCheck().check(
        Buffer.from('nope').toString('base64'),
        'x',
      ),
    ).toEqual({ kind: 'legacy-provider-unavailable' });
  });

  it.skipIf(isLegacyProviderEnabled)(
    'rejects a legacy container in a process without the provider',
    () => {
      expect(
        createNodeTlsLoadCheck().check(
          fixture('client-legacy.p12'),
          'test-legacy',
        ),
      ).toEqual({ kind: 'legacy-provider-unavailable' });
    },
  );

  it('maps a legacy container to legacy-provider-unavailable without the flag and loads it with the flag', async () => {
    expect(await checkInChild([], 'client-legacy.p12', 'test-legacy')).toEqual({
      kind: 'legacy-provider-unavailable',
    });
    expect(
      await checkInChild(
        ['--openssl-legacy-provider'],
        'client-legacy.p12',
        'test-legacy',
      ),
    ).toBeNull();
  });
});
