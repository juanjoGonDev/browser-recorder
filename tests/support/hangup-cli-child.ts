/**
 * A child process that runs the real command-line wiring and the real signal
 * adapter with a stand-in replay whose cancel writes `run.json`. The parent
 * sends SIGHUP and expects the log and exit code 129.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import type { RunView } from '../../src/cli/application/ports/replay-command-services.ts';
import { createProcessInterruptSignals } from '../../src/cli/adapters/process-interrupt-signals.ts';
import { runCliApp } from '../../src/composition/run-cli-app.ts';
import { createNodeRunLogStore } from '../../src/replay-run-log/adapters/node-run-log-store.ts';
import { createRunLogService } from '../../src/replay-run-log/application/run-log-service.ts';
import { atomicWriteFile } from '../../src/script-library/adapters/atomic-write-file.ts';
import { BUNDLED_CHOICE } from './browser-fixtures.ts';
import { recordingOf } from './golden-recordings.ts';

const runsRoot = process.argv[2] ?? '';
mkdirSync(path.join(runsRoot, 'demo'), { recursive: true });

const runLog = createRunLogService({
  store: createNodeRunLogStore({
    runsPathOf: (slug) => path.join(runsRoot, slug, 'runs'),
    atomicWrite: atomicWriteFile,
  }),
  now: () => new Date(),
});

const view: RunView = {
  status: 'cancelled',
  steps: [],
  lastStepIndex: null,
  errorMessage: null,
  warnings: [],
  stderrTail: [],
  runDirectory: null,
};

async function startReplay(): Promise<never> {
  const folder = await runLog.reserveRun('demo');
  let finish: (view: RunView) => void = () => undefined;
  const finished = new Promise<RunView>((resolve) => {
    finish = resolve;
  });
  // A live handle, as the real replay child is.
  const keepAlive = setInterval(() => undefined, 1_000);
  process.stdout.write('ready\n');
  return {
    name: 'Demo',
    events: [],
    warnings: [],
    subscribe: () => () => undefined,
    cancel: async () => {
      if (folder !== null) {
        await runLog.recordRun(folder, {
          recording: recordingOf([], {
            slug: 'demo',
            browser: BUNDLED_CHOICE,
          }),
          timing: 'recorded',
          outcome: 'cancelled',
          exitCode: null,
          errorMessage: null,
          errorStepIndex: null,
          steps: [],
          block: null,
          navigations: { entries: [], droppedCount: 0 },
          requests: { entries: [], droppedCount: 0 },
          evidence: [],
          warnings: [],
          stderrTail: [],
        });
      }
      clearInterval(keepAlive);
      finish(view);
    },
    finished,
    released: finished.then(() => undefined),
  } as never;
}

const code = await runCliApp(['replay', 'demo'], {
  nodeVersion: process.versions.node,
  output: {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
    flush: () => Promise.resolve(),
    hasOutColor: false,
    hasErrColor: false,
  },
  signals: createProcessInterruptSignals({
    source: process,
    platform: process.platform,
  }),
  version: () => '0',
  createServices: () => ({
    listRecordings: () => Promise.resolve([{ slug: 'demo', name: 'Demo' }]),
    now: () => performance.now(),
    startReplay,
    inputsOf: () => Promise.resolve([]),
    readInputFile: () => Promise.resolve({ kind: 'read', values: {} }),
    today: () => '2027-01-14',
  }),
});
process.exit(code);
