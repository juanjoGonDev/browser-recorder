import { describe, expect, it } from 'vitest';

import { tokenizeArgv } from '../../../src/cli/adapters/tokenize-argv.ts';
import { runReplayCommand } from '../../../src/cli/application/run-replay-command.ts';
import { interpretArguments } from '../../../src/cli/domain/interpret-arguments.ts';
import { usageText } from '../../../src/cli/domain/usage-text.ts';
import type { EnvelopeSource } from '../../../src/shared/domain/result-envelope.ts';
import type { RunView } from '../../../src/cli/application/ports/replay-command-services.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import {
  createFakeOutput,
  createFakeRun,
  createFakeServices,
  createFakeSignals,
  stepView,
} from '../../support/cli-fakes.ts';
import { resultRecord } from '../../support/result-records.ts';

const price = resultRecord({
  type: 'money',
  value: { amount: 1234.56, currency: 'EUR' },
});
const soldOut = resultRecord({
  name: 'isAvailable',
  kind: 'assert',
  type: 'boolean',
  status: 'false',
  value: false,
  step: 1,
});

function record(overrides: Partial<EnvelopeSource> = {}): EnvelopeSource {
  return {
    runId: 'run-1',
    slug: 'demo',
    status: 'succeeded',
    durationMs: 5,
    results: [],
    error: null,
    ...overrides,
  };
}

interface Options {
  readonly isJson?: boolean;
  readonly query?: string;
  readonly isInterrupted?: boolean;
}

async function replay(view: Partial<RunView>, options: Options = {}) {
  const output = createFakeOutput();
  const signals = createFakeSignals();
  const run = createFakeRun([]);
  const services = createFakeServices([{ slug: 'demo', name: 'Demo' }], () => {
    if (options.isInterrupted) signals.emit('SIGINT');
    run.finish(stepView([], { status: 'succeeded', ...view }));
    run.release();
    return Promise.resolve(run);
  });
  const exitCode = await runReplayCommand(
    {
      kind: 'replay',
      query: options.query ?? 'demo',
      timing: RECORDED_TIMING,
      isHeadless: true,
      isJson: options.isJson ?? false,
      inputs: { pairs: [], file: null },
    },
    { services, output, signals },
  );
  return { exitCode, output };
}

describe('src/cli/application/run-replay-command.ts results', () => {
  it('prints a results block after the summary', async () => {
    const { exitCode, output } = await replay({
      record: record({ results: [price] }),
    });
    expect(exitCode).toBe(0);
    expect(output.stdout()).toMatch(
      /replayed in .*\nresults\n {2}price {2}1234\.56 EUR\n/u,
    );
  });

  it('shows a list, an errored and a missing result', async () => {
    const { output } = await replay({
      record: record({
        results: [
          resultRecord({ name: 'sizes', value: ['S', 'M'] }),
          resultRecord({
            name: 'broken',
            status: 'error',
            value: null,
            code: 'parse-failed',
          }),
          resultRecord({ name: 'gone', status: 'missing', value: null }),
        ],
      }),
    });
    expect(output.stdout()).toContain('sizes  S, M');
    expect(output.stdout()).toContain('broken  (error: parse-failed)');
    expect(output.stdout()).toContain('gone  (missing)');
  });

  it('exits 4 for a false assertion and shows it', async () => {
    const { exitCode, output } = await replay({
      record: record({ results: [soldOut] }),
    });
    expect(exitCode).toBe(4);
    expect(output.stdout()).toContain('isAvailable  false');
  });

  it('keeps the failure code over a false assertion', async () => {
    const { exitCode } = await replay({
      status: 'failed',
      record: record({ status: 'failed', results: [soldOut] }),
    });
    expect(exitCode).toBe(1);
  });

  it('puts one envelope alone on stdout with --json and keeps exit 4', async () => {
    const { exitCode, output } = await replay(
      { record: record({ results: [soldOut] }), warnings: ['careful'] },
      { isJson: true },
    );
    expect(exitCode).toBe(4);
    expect(JSON.parse(output.stdout())).toMatchObject({
      status: 'succeeded',
      output: { isAvailable: false },
    });
    expect(output.stderr()).toContain('careful');
    expect(output.stderr()).toContain('replayed in');
  });

  it('prints a failed envelope when no recording matches', async () => {
    const { exitCode, output } = await replay(
      {},
      { isJson: true, query: 'nope' },
    );
    expect(exitCode).toBe(2);
    expect(JSON.parse(output.stdout())).toMatchObject({
      status: 'failed',
      results: [],
      output: {},
    });
  });

  it('prints one failed envelope when the replay throws', async () => {
    const output = createFakeOutput();
    const services = {
      ...createFakeServices([], () => Promise.reject(new Error('unused'))),
      listRecordings: () => Promise.reject(new Error('boom')),
    };
    const running = runReplayCommand(
      {
        kind: 'replay',
        query: 'demo',
        timing: RECORDED_TIMING,
        isHeadless: true,
        isJson: true,
        inputs: { pairs: [], file: null },
      },
      { services, output, signals: createFakeSignals() },
    );
    await expect(running).rejects.toThrow('boom');
    expect(output.stdout().trim().split('\n')).toHaveLength(1);
    expect(JSON.parse(output.stdout())).toMatchObject({ status: 'failed' });
  });

  it('prints a cancelled envelope for an interrupt', async () => {
    const { exitCode, output } = await replay(
      { record: record({ results: [price] }) },
      { isJson: true, isInterrupted: true },
    );
    expect(exitCode).toBe(130);
    expect(JSON.parse(output.stdout())).toMatchObject({ status: 'cancelled' });
  });
});

describe('src/cli/domain/usage-text.ts results', () => {
  it('lists the --json option and exit code 4', () => {
    expect(usageText()).toContain('--json');
    expect(usageText()).toMatch(/^ {2}4 {4}/mu);
  });

  it('refuses --json for mcp', () => {
    const command = interpretArguments(tokenizeArgv(['mcp', '--json']));
    expect(command.kind).toBe('usage-error');
  });
});
