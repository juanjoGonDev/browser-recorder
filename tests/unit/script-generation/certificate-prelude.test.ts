import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

import { certificatePrelude } from '../../../src/script-generation/domain/certificate-prelude.ts';
import { runNodeModule } from '../../support/run-node-module.ts';

const FIXTURES = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'certificates',
);
const MODERN_PFX = readFileSync(
  path.join(FIXTURES, 'client-modern.p12'),
).toString('base64');
const MODERN_PASSWORD = 'test-modern';
const SECRET = 'hunter2-never-printed';

function handoff(overrides: Record<string, unknown> = {}): string {
  return `${JSON.stringify({
    version: 1,
    certificate: {
      label: 'FNMT',
      pfx: MODERN_PFX,
      passphrase: MODERN_PASSWORD,
      origins: ['https://a.test', 'https://b.test'],
      ...overrides,
    },
  })}\n`;
}

function program(body: string): string {
  return `import tls from 'node:tls';\n${certificatePrelude}\n${body}\n`;
}

function run(body: string, stdin?: string, shouldCloseStdin = true) {
  return runNodeModule(program(body), {
    ...(stdin === undefined ? {} : { stdin }),
    shouldCloseStdin: shouldCloseStdin,
  });
}

const READ = 'const certificates = await readClientCertificates();';

function errorMessage(stdout: string): string {
  const match = /^::error - (.*)$/mu.exec(stdout);
  return match === null ? '' : (JSON.parse(match[1]) as string);
}

describe('src/script-generation/domain/certificate-prelude.ts', () => {
  it('reads the first line into one entry per origin', async () => {
    const result = await run(
      `${READ}
      console.log(JSON.stringify(certificates.map((c) => [c.origin, c.passphrase, c.pfx.length > 0])));`,
      handoff(),
    );
    expect(JSON.parse(result.stdout.trim())).toStrictEqual([
      ['https://a.test', MODERN_PASSWORD, true],
      ['https://b.test', MODERN_PASSWORD, true],
    ]);
    expect(result.exitCode).toBe(0);
  });

  it('leaves later lines on stdin for the abort reader', async () => {
    const result = await run(
      `${READ}
      let rest = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (chunk) => { rest += chunk; });
      process.stdin.on('end', () => console.log(JSON.stringify(rest)));`,
      `${handoff()}abort\n`,
    );
    expect(JSON.parse(result.stdout.trim())).toBe('abort\n');
  });

  it('fails fast when stdin ends without a line', async () => {
    const result = await run(READ);
    expect(errorMessage(result.stdout)).toBe(
      'browser-recorder did not hand over the client certificate.',
    );
    expect(result.exitCode).toBe(1);
  });

  it('fails fast when stdin ends early in the middle of a line', async () => {
    const result = await run(READ, '{"version":1');
    expect(errorMessage(result.stdout)).toContain('did not hand over');
    expect(result.exitCode).toBe(1);
  });

  it('fails fast when the line does not arrive in time', async () => {
    const result = await run(
      'const certificates = await readClientCertificates(process.stdin, { timeoutMs: 100 });',
      undefined,
      false,
    );
    expect(errorMessage(result.stdout)).toContain('did not hand over');
    expect(result.exitCode).toBe(1);
  });

  it.each([
    ['not JSON', `not json ${SECRET}\n`],
    ['an unknown version', handoff().replace('"version":1', '"version":2')],
    ['an empty origin list', handoff({ origins: [] })],
    ['an http origin', handoff({ origins: ['http://a.test'] })],
    ['a missing passphrase', handoff({ passphrase: undefined })],
    ['too many origins', handoff({ origins: manyOrigins(33) })],
  ])('rejects %s without echoing the payload', async (_name, line) => {
    const result = await run(READ, line);
    expect(errorMessage(result.stdout)).toContain('did not hand over');
    expect(result.stdout).not.toContain(SECRET);
    expect(result.stdout).not.toContain(MODERN_PASSWORD);
    expect(result.exitCode).toBe(1);
  });

  it('rejects a first line larger than the cap', async () => {
    const result = await run(
      'const certificates = await readClientCertificates(process.stdin, { maxBytes: 1024 });',
      `${'x'.repeat(4096)}\n`,
    );
    expect(errorMessage(result.stdout)).toContain('did not hand over');
    expect(result.exitCode).toBe(1);
  });

  it('names the label when the secure context cannot load the file', async () => {
    const result = await run(READ, handoff({ pfx: 'AAAA', label: 'Mine' }));
    const message = errorMessage(result.stdout);
    expect(message).toContain('"Mine"');
    expect(message).toContain('OpenSSL legacy provider');
    expect(message).not.toContain(MODERN_PASSWORD);
    expect(result.exitCode).toBe(1);
  });

  it('ignores a certificate-like value in the environment', async () => {
    const result = await runNodeModule(program(READ), {
      env: { BROWSER_RECORDER_CERTIFICATE_HANDOFF: handoff() },
      shouldCloseStdin: true,
    });
    expect(errorMessage(result.stdout)).toContain('did not hand over');
    expect(result.exitCode).toBe(1);
  });

  it('adds the entries to the launch options of the wrapped launcher', async () => {
    const result = await run(
      `const seen = [];
      const chromium = { launchPersistentContext: (dir, options) => { seen.push([dir, options]); return 'ctx'; } };
      const certificates = [{ origin: 'https://a.test', pfx: Buffer.from('x'), passphrase: 'p' }];
      const wrapped = withClientCertificates(chromium, certificates);
      const out = wrapped.launchPersistentContext('/dir', { headless: true });
      console.log(JSON.stringify([out, seen[0][0], seen[0][1].headless, seen[0][1].clientCertificates.length]));`,
    );
    expect(JSON.parse(result.stdout.trim())).toStrictEqual([
      'ctx',
      '/dir',
      true,
      1,
    ]);
  });
});

function manyOrigins(count: number): string[] {
  return Array.from({ length: count }, (_, i) => `https://o${i}.test`);
}
