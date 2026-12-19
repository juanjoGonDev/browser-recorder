/**
 * A child process that runs the real TUI entry wiring with a stand-in session
 * and a run log on disk. The parent sends SIGHUP and expects `run.json`.
 */
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import { runTuiApp } from '../../src/composition/run-tui-app.ts';
import { createNodeRunLogStore } from '../../src/replay-run-log/adapters/node-run-log-store.ts';
import { createRunLogService } from '../../src/replay-run-log/application/run-log-service.ts';
import { atomicWriteFile } from '../../src/script-library/adapters/atomic-write-file.ts';
import { BUNDLED_CHOICE } from './browser-fixtures.ts';
import { recordingOf } from './golden-recordings.ts';

const runsRoot = process.argv[2] ?? '';
const KEEP_ALIVE_MS = 60_000;
// The store never recreates a recording folder, so the recording must exist.
mkdirSync(path.join(runsRoot, 'demo'), { recursive: true });

const runLog = createRunLogService({
  store: createNodeRunLogStore({
    runsPathOf: (slug) => path.join(runsRoot, slug, 'runs'),
    atomicWrite: atomicWriteFile,
  }),
  now: () => new Date(),
});

const terminal = {
  isTTY: true,
  columns: 80,
  rows: 24,
  setRawMode: () => undefined,
  resume: () => undefined,
  pause: () => undefined,
  on: () => undefined,
  off: () => undefined,
  write: () => true,
};

async function cancelReplay(): Promise<void> {
  const folder = await runLog.reserveRun('demo');
  if (folder === null) return;
  await runLog.recordRun(folder, {
    recording: recordingOf([], { slug: 'demo', browser: BUNDLED_CHOICE }),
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

await runTuiApp({
  nodeVersion: process.versions.node,
  input: terminal,
  output: terminal,
  process,
  env: {},
  createServices: () => ({ persistActiveRecording: cancelReplay }) as never,
  runSession: () => {
    process.stdout.write('ready\n');
    return new Promise<void>((resolve) => {
      setTimeout(resolve, KEEP_ALIVE_MS);
    });
  },
});
