import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createChildCertificateInspector } from '../../../src/certificate-vault/adapters/child-certificate-inspector.ts';
import { createCommandRunner } from '../../../src/certificate-vault/adapters/command-runner.ts';

const pfx = (name: string): string =>
  readFileSync(
    resolve(import.meta.dirname, '../../fixtures/certificates', name),
  ).toString('base64');

const build = (nodeArgs?: readonly string[]) =>
  createChildCertificateInspector({
    runner: createCommandRunner(),
    execPath: process.execPath,
    environment: { PATH: process.env['PATH'] ?? '' },
    ...(nodeArgs === undefined ? {} : { nodeArgs }),
  });

describe('src/certificate-vault/adapters/child-certificate-inspector.ts (real node, fixtures)', () => {
  it('reads the modern client leaf, not the CA', async () => {
    const result = await build().inspect(
      pfx('client-modern.p12'),
      'test-modern',
    );

    expect(result).toMatchObject({
      kind: 'ok',
      subject: 'CN=BROWSER RECORDER TEST - 00000000T',
    });
    if (result.kind === 'ok') {
      expect(new Date(result.validTo).getUTCFullYear()).toBe(2126);
      expect(result.fingerprint256).toMatch(/^([0-9A-F]{2}:){31}[0-9A-F]{2}$/u);
    }
  });

  it('accepts legacy RC2/3DES encryption because the child enables the provider', async () => {
    const result = await build().inspect(
      pfx('client-legacy.p12'),
      'test-legacy',
    );

    expect(result).toMatchObject({ kind: 'ok' });
  });

  it('reads two different certificates from the modern and the legacy container', async () => {
    const modern = await build().inspect(
      pfx('client-modern.p12'),
      'test-modern',
    );
    const legacy = await build().inspect(
      pfx('client-legacy.p12'),
      'test-legacy',
    );

    expect(modern).toMatchObject({ kind: 'ok' });
    expect(legacy).toMatchObject({ kind: 'ok' });
    expect(modern).not.toEqual(legacy);
  });

  it('reports a wrong password for a real container', async () => {
    expect(await build().inspect(pfx('client-modern.p12'), 'nope')).toEqual({
      kind: 'wrong-password',
    });
  });

  it('reports garbage as not-a-certificate', async () => {
    const garbage = Buffer.from('this is plain text, not a pfx').toString(
      'base64',
    );

    expect(await build().inspect(garbage, 'x')).toEqual({
      kind: 'not-a-certificate',
    });
  });

  it('reports a legacy container as unsupported when the provider is not enabled', async () => {
    expect(
      await build([]).inspect(pfx('client-legacy.p12'), 'test-legacy'),
    ).toEqual({ kind: 'unsupported' });
  });
});
