import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import type { ResultEnvelope } from '../../src/shared/domain/result-envelope.ts';
import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';
import {
  BUILD_TIMEOUT_MS,
  createTempPackageRoot,
  type TempPackageRoot,
} from '../support/cli-package-root.ts';
import { startFixtureServer } from '../support/fixture-server.ts';
import type { FixtureServer } from '../support/fixture-server.ts';
import { resultRecording } from '../support/result-recording.ts';
import { assertStep, extractStep } from '../support/result-steps.ts';
import { cssTarget } from '../support/workflow-steps.ts';

const OFFSET_MS = 100;

function visible(selector: string, windowMs = 300) {
  return {
    windowMs,
    predicate: {
      kind: 'element',
      target: cssTarget(selector),
      state: 'visible',
    },
  } as const;
}

const PRICE = extractStep(OFFSET_MS, {
  type: 'money',
  transforms: [{ kind: 'money', decimal: ',', group: '.' }],
});
const BUY = assertStep(OFFSET_MS, { condition: visible('#buy') });
const GONE = assertStep(OFFSET_MS, {
  name: 'isGone',
  condition: visible('#gone'),
  onFalse: 'stop',
});

const RECORDINGS: Readonly<Record<string, readonly RecordingEvent[]>> = {
  pass: [
    BUY,
    PRICE,
    extractStep(OFFSET_MS, {
      name: 'sizes',
      target: cssTarget('.size'),
      multiple: { maxItems: 5 },
      transforms: [{ kind: 'trim' }],
    }),
    extractStep(OFFSET_MS, {
      name: 'note',
      target: cssTarget('#gone'),
      isRequired: false,
      windowMs: 200,
    }),
  ],
  'sold-out': [GONE, PRICE],
  missing: [
    extractStep(OFFSET_MS, { target: cssTarget('#gone'), windowMs: 200 }),
  ],
  unreadable: [
    extractStep(OFFSET_MS, {
      target: cssTarget('#na'),
      type: 'number',
      transforms: [{ kind: 'number', decimal: '.', group: '' }],
    }),
  ],
  'false-then-fail': [
    assertStep(OFFSET_MS, { condition: visible('#gone') }),
    extractStep(OFFSET_MS, { target: cssTarget('#gone'), windowMs: 200 }),
  ],
  slow: [assertStep(OFFSET_MS, { condition: visible('#gone', 30_000) })],
};

describe('node dist/main.js replay with results (headless)', () => {
  let server: FixtureServer;
  let pkg: TempPackageRoot;

  beforeAll(async () => {
    server = await startFixtureServer();
    pkg = await createTempPackageRoot();
    for (const [slug, steps] of Object.entries(RECORDINGS)) {
      const recording = resultRecording(server.urlFor('results.html'), steps);
      pkg.writeRecording({ ...recording, slug, name: slug });
    }
  }, BUILD_TIMEOUT_MS);

  afterAll(async () => {
    pkg.dispose();
    await server.close();
  });

  async function json(slug: string) {
    const run = await pkg.run(['replay', slug, '--json']);
    return {
      code: run.code,
      envelope: JSON.parse(run.stdout) as ResultEnvelope,
    };
  }

  it('prints the results block after the summary', async () => {
    const run = await pkg.run(['replay', 'pass']);
    expect(run.code).toBe(0);
    expect(run.stdout).toContain('  price  1234.56 EUR');
    expect(run.stdout).toContain('  sizes  S, M, L');
    expect(run.stdout).toContain('  note  (missing)');
  });

  it('writes one envelope with every value for a passing run', async () => {
    const { code, envelope } = await json('pass');
    expect(code).toBe(0);
    expect(envelope.output).toEqual({
      isAvailable: true,
      price: { amount: 1234.56, currency: 'EUR' },
      sizes: ['S', 'M', 'L'],
      note: null,
    });
    expect(envelope.error).toBeNull();
  });

  it('exits 4 when a stopping assertion is false', async () => {
    const { code, envelope } = await json('sold-out');
    expect(code).toBe(4);
    expect(envelope.status).toBe('succeeded');
    expect(envelope.results.map((each) => each.status)).toEqual([
      'false',
      'skipped',
    ]);
  });

  it('exits 1, never 3, for a required element that never appears', async () => {
    const { code, envelope } = await json('missing');
    expect(code).toBe(1);
    expect(envelope.error?.code).toBe('not-found');
  });

  it('exits 1 with parse-failed for unreadable text', async () => {
    const { code, envelope } = await json('unreadable');
    expect(code).toBe(1);
    expect(envelope.error?.code).toBe('parse-failed');
  });

  it('keeps the failure code after a false assertion', async () => {
    const { code, envelope } = await json('false-then-fail');
    expect(code).toBe(1);
    expect(envelope.output['isAvailable']).toBe(false);
  });

  // Windows cannot deliver SIGINT to a child without killing it.
  it.skipIf(process.platform === 'win32')(
    'writes a cancelled envelope on an interrupt',
    async () => {
      const running = pkg.start(['replay', 'slow', '--json']);
      setTimeout(() => running.child.kill('SIGINT'), 4000);
      const run = await running.result;
      expect(run.code).toBe(130);
      expect((JSON.parse(run.stdout) as ResultEnvelope).status).toBe(
        'cancelled',
      );
    },
  );
});
