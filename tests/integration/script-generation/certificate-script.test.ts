import { readFileSync, rmSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import type { NodeRun } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const FIXTURES = path.join(
  import.meta.dirname,
  '..',
  '..',
  'fixtures',
  'certificates',
);
const LEGACY_FLAG = { NODE_OPTIONS: '--openssl-legacy-provider' };
const LONG_WAIT_MS = 60_000;
const ABORT_EXIT_CODE = 130;
const ORIGINS = ['https://a.test', 'https://b.test'];

// A stand-in for the engine: it reports the launch options and gives back an
// inert context, so no browser ever starts.
const STUB_PATCHRIGHT = String.raw`import { EventEmitter } from 'node:events';
export const chromium = {
  async launchPersistentContext(_dir, options) {
    const entries = options.clientCertificates;
    console.log('LAUNCH ' + JSON.stringify({
      certificates: entries === undefined ? null : entries.map((entry) => ({
        origin: entry.origin,
        passphrase: entry.passphrase,
        hasPfx: Buffer.isBuffer(entry.pfx) && entry.pfx.length > 0,
      })),
    }));
    const context = new EventEmitter();
    context.pages = () => [];
    context.newPage = async () => new EventEmitter();
    context.close = async () => {};
    return context;
  },
};
`;

const EVENTS: readonly RecordingEvent[] = [
  {
    kind: 'page-opened',
    offsetMs: 0,
    pageId: 'page1',
    openerPageId: null,
    cause: 'user',
    url: 'about:blank',
  },
  { kind: 'goto', offsetMs: LONG_WAIT_MS, pageId: 'page1', url: 'about:blank' },
];

function pfxOf(file: string): string {
  return readFileSync(path.join(FIXTURES, file)).toString('base64');
}

function handoffLine(file: string, passphrase: string): string {
  return `${JSON.stringify({
    version: 1,
    certificate: {
      label: 'Test',
      pfx: pfxOf(file),
      passphrase,
      origins: ORIGINS,
      extraCaCertificates: [],
    },
  })}\n`;
}

function launched(run: NodeRun): unknown {
  const line = run.stdout.split('\n').find((l) => l.startsWith('LAUNCH '));
  return line === undefined ? null : JSON.parse(line.slice('LAUNCH '.length));
}

describe('assigned generated script with a stub launcher', () => {
  let scratch: string;
  const assigned = generateScript(
    recordingOf(EVENTS, { certificate: { id: 'c1', origins: ORIGINS } }),
  );

  beforeAll(() => {
    scratch = createScratchDir('certificate-script-');
  });

  afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
  });

  function execute(
    source: string,
    stdin: string | undefined,
    env: Readonly<Record<string, string>> = {},
  ): Promise<NodeRun> {
    return runNodeModule(source, {
      directory: scratch,
      files: {
        'node_modules/patchright/package.json':
          '{"name":"patchright","type":"module","main":"index.mjs"}',
        'node_modules/patchright/index.mjs': STUB_PATCHRIGHT,
      },
      ...(stdin === undefined ? {} : { stdin }),
      shouldCloseStdin: true,
      env: { BROWSER_RECORDER_HEADLESS: '1', ...env },
    });
  }

  it('gives each origin its own client certificate entry (modern file)', async () => {
    const run = await execute(
      assigned,
      handoffLine('client-modern.p12', 'test-modern'),
    );
    expect(launched(run)).toStrictEqual({
      certificates: ORIGINS.map((origin) => ({
        origin,
        passphrase: 'test-modern',
        hasPfx: true,
      })),
    });
  });

  it('loads a legacy file when the script runs with the legacy provider', async () => {
    const run = await execute(
      assigned,
      handoffLine('client-legacy.p12', 'test-legacy'),
      LEGACY_FLAG,
    );
    expect(launched(run)).not.toBeNull();
  });

  it('fails fast on a legacy file without the legacy provider', async () => {
    const run = await execute(
      assigned,
      handoffLine('client-legacy.p12', 'test-legacy'),
    );
    expect(launched(run)).toBeNull();
    expect(run.stdout).toContain('OpenSSL legacy provider');
    expect(run.exitCode).toBe(1);
  });

  it('still aborts on a line that arrives in the same chunk as the hand-off', async () => {
    const run = await execute(
      assigned,
      `${handoffLine('client-modern.p12', 'test-modern')}abort\n`,
    );
    expect(launched(run)).not.toBeNull();
    expect(run.exitCode).toBe(ABORT_EXIT_CODE);
  });

  it.each([
    ['a missing line', undefined],
    ['a malformed line', 'definitely not json\n'],
  ])('prints ::error and launches nothing on %s', async (_name, stdin) => {
    const run = await execute(assigned, stdin);
    expect(run.stdout).toMatch(/^::error - ".*"$/mu);
    expect(launched(run)).toBeNull();
    expect(run.exitCode).toBe(1);
  });

  it('does not use a certificate-like value from the environment', async () => {
    const run = await execute(assigned, undefined, {
      BROWSER_RECORDER_CERTIFICATE_HANDOFF: handoffLine(
        'client-modern.p12',
        'test-modern',
      ),
    });
    expect(launched(run)).toBeNull();
    expect(run.exitCode).toBe(1);
  });

  it('keeps the unchanged abort protocol for an unassigned script', async () => {
    const run = await execute(generateScript(recordingOf(EVENTS)), 'abort\n');
    expect(launched(run)).toStrictEqual({ certificates: null });
    expect(run.exitCode).toBe(ABORT_EXIT_CODE);
  });
});
