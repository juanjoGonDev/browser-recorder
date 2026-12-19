import { X509Certificate } from 'node:crypto';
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
const INTERMEDIATE_PEM = new X509Certificate(
  readFileSync(path.join(FIXTURES, 'aia-intermediate.cer')),
).toString();
const INTERMEDIATE_FINGERPRINT = new X509Certificate(INTERMEDIATE_PEM)
  .fingerprint256;
const MALFORMED_PEM =
  '-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n';

function handoff(overrides: Record<string, unknown> = {}): string {
  return `${JSON.stringify({
    version: 1,
    certificate: {
      label: 'FNMT',
      pfx: MODERN_PFX,
      passphrase: MODERN_PASSWORD,
      origins: ['https://a.test', 'https://b.test'],
      extraCaCertificates: [],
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

/**
 * The prelude over a `tls` object that wraps the real module with overrides.
 * The intermediate reaches the child as `process.env.SYSTEM_PEM`, as data,
 * never spliced into the code.
 */
function runWithTls(overrides: string, body: string, stdin: string) {
  return runNodeModule(
    `import realTls from 'node:tls';
const tls = { ...realTls, ${overrides} };
${certificatePrelude}
${body}
`,
    { stdin, shouldCloseStdin: true, env: { SYSTEM_PEM: INTERMEDIATE_PEM } },
  );
}

/** Fingerprints of Node's default list, printed as JSON by the child. */
const PRINT_DEFAULT_FINGERPRINTS = `const crypto = process.getBuiltinModule('node:crypto');
console.log(JSON.stringify(tls.getCACertificates('default').map((pem) => new crypto.X509Certificate(pem).fingerprint256)));`;

/** Reads the default list around the hand-off and prints both fingerprint sets. */
function listAroundHandoff(tlsName: 'tls' | 'realTls'): string {
  return `const fingerprints = () => ${tlsName}.getCACertificates('default').map((pem) => new (process.getBuiltinModule('node:crypto').X509Certificate)(pem).fingerprint256);
const before = fingerprints();
${READ}
console.log(JSON.stringify({ entries: certificates.length, before, after: fingerprints() }));`;
}

interface ListAround {
  readonly entries: number;
  readonly before: string[];
  readonly after: string[];
}

/** Node's default list as a set, before and after, and that it was not empty. */
function expectListUnchanged(stdout: string): void {
  const { entries, before, after } = JSON.parse(stdout.trim()) as ListAround;
  expect(entries).toBe(2);
  expect(before.length).toBeGreaterThan(1);
  expect(new Set(after)).toEqual(new Set(before));
}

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

  it('adds the handed-over intermediates to the default CA list', async () => {
    const withExtra = await run(
      `${READ}
      ${PRINT_DEFAULT_FINGERPRINTS}`,
      handoff({ extraCaCertificates: [INTERMEDIATE_PEM] }),
    );
    const without = await run(
      `${READ}
      ${PRINT_DEFAULT_FINGERPRINTS}`,
      handoff(),
    );
    const fingerprints = JSON.parse(withExtra.stdout.trim()) as string[];
    expect(fingerprints).toContain(INTERMEDIATE_FINGERPRINT);
    expect(JSON.parse(without.stdout.trim())).not.toContain(
      INTERMEDIATE_FINGERPRINT,
    );
    expect(withExtra.exitCode).toBe(0);
  });

  it('still returns every entry with an empty extra list', async () => {
    const result = await run(
      `${READ}
      console.log(certificates.length);`,
      handoff({ extraCaCertificates: [] }),
    );
    expect(result.stdout.trim()).toBe('2');
  });

  it('keeps the system roots in the default list even without extras', async () => {
    const result = await runWithTls(
      `getCACertificates: (kind) => kind === 'system' ? [process.env.SYSTEM_PEM] : realTls.getCACertificates(kind)`,
      `${READ}
      ${PRINT_DEFAULT_FINGERPRINTS}`,
      handoff(),
    );
    expect(JSON.parse(result.stdout.trim())).toContain(
      INTERMEDIATE_FINGERPRINT,
    );
  });

  it.each([
    [
      'a missing extraCaCertificates',
      handoff({ extraCaCertificates: undefined }),
    ],
    [
      'a non-array extraCaCertificates',
      handoff({ extraCaCertificates: 'PEM' }),
    ],
    [
      'a non-string entry',
      handoff({ extraCaCertificates: [INTERMEDIATE_PEM, 7] }),
    ],
  ])('rejects %s as a failed hand-off', async (_name, line) => {
    const result = await run(READ, line);
    expect(errorMessage(result.stdout)).toContain('did not hand over');
    expect(result.exitCode).toBe(1);
  });

  it('leaves the abort line unread when the hand-off arrives with it', async () => {
    const result = await run(
      `${READ}
      let rest = '';
      process.stdin.setEncoding('utf8');
      process.stdin.on('data', (chunk) => { rest += chunk; });
      process.stdin.on('end', () => console.log(JSON.stringify(rest)));`,
      `${handoff({ extraCaCertificates: [INTERMEDIATE_PEM] })}abort\n`,
    );
    expect(JSON.parse(result.stdout.trim())).toBe('abort\n');
  });

  it('passes a certificate that is also in the system store once', async () => {
    const result = await runWithTls(
      `getCACertificates: (kind) => kind === 'system' ? [process.env.SYSTEM_PEM] : realTls.getCACertificates(kind),
      setDefaultCACertificates: (list) => { globalThis.passed = list; }`,
      `${READ}
      console.log(globalThis.passed.filter((pem) => pem === process.env.SYSTEM_PEM).length);`,
      handoff({ extraCaCertificates: [INTERMEDIATE_PEM] }),
    );
    expect(result.stdout.trim()).toBe('1');
  });

  it('calls setDefaultCACertificates once, with the default and system certificates for an empty list', async () => {
    const result = await runWithTls(
      `getCACertificates: (kind) => kind === 'system' ? [process.env.SYSTEM_PEM] : realTls.getCACertificates(kind),
      setDefaultCACertificates: (list) => { (globalThis.calls ??= []).push(list); }`,
      `${READ}
      console.log(JSON.stringify([globalThis.calls.length, globalThis.calls[0].includes(process.env.SYSTEM_PEM), globalThis.calls[0].length]));`,
      handoff({ extraCaCertificates: [] }),
    );
    const [calls, hasSystem, size] = JSON.parse(result.stdout.trim()) as [
      number,
      boolean,
      number,
    ];
    expect([calls, hasSystem]).toEqual([1, true]);
    expect(size).toBeGreaterThan(1);
  });

  it('stays silent for a malformed PEM, keeps the list and still returns the entries', async () => {
    const result = await run(
      listAroundHandoff('tls'),
      handoff({ extraCaCertificates: [INTERMEDIATE_PEM, MALFORMED_PEM] }),
    );
    expectListUnchanged(result.stdout);
    expect(result.stderr).toBe('');
    expect(result.exitCode).toBe(0);
  });

  it('stays silent when setting the default list throws and keeps the list', async () => {
    const result = await runWithTls(
      `setDefaultCACertificates: () => { throw new Error('refused'); }`,
      listAroundHandoff('realTls'),
      handoff({ extraCaCertificates: [INTERMEDIATE_PEM] }),
    );
    expectListUnchanged(result.stdout);
    expect(result.stderr).toBe('');
  });

  it('stays silent when reading the list throws and keeps the list', async () => {
    const result = await runWithTls(
      `getCACertificates: () => { throw new Error('no store'); }`,
      listAroundHandoff('realTls'),
      handoff({ extraCaCertificates: [INTERMEDIATE_PEM] }),
    );
    expectListUnchanged(result.stdout);
    expect(result.stderr).toBe('');
  });

  it('stays silent on a Node without the CA list API', async () => {
    const result = await runWithTls(
      `getCACertificates: undefined, setDefaultCACertificates: undefined`,
      `${READ}
      console.log(certificates.length);`,
      handoff({ extraCaCertificates: [INTERMEDIATE_PEM] }),
    );
    expect(result.stdout.trim()).toBe('2');
    expect(result.stderr).toBe('');
  });

  it('counts a throwing system list as empty', async () => {
    const result = await runWithTls(
      `getCACertificates: (kind) => { if (kind === 'system') throw new Error('no system store'); return realTls.getCACertificates(kind); }`,
      `${READ}
      ${PRINT_DEFAULT_FINGERPRINTS}`,
      handoff({ extraCaCertificates: [INTERMEDIATE_PEM] }),
    );
    expect(JSON.parse(result.stdout.trim())).toContain(
      INTERMEDIATE_FINGERPRINT,
    );
    expect(result.stderr).toBe('');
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
