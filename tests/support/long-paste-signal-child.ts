/**
 * A child process that runs the interactive app with the product's own
 * signal wiring: the terminal adapter's SIGTERM guard and the app's
 * exit-after-saving deadline. Saving the live work writes the run log of a
 * recording with a long paste through the real run-log service, redaction
 * and store, as cancelling a replay does. No browser starts: tests never open
 * one, and the browser's own stop is outside what this measures. It prints
 * `ready` once the guards are installed; the process exit code is the one the
 * app leaves with.
 */
import { EventEmitter } from 'node:events';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

import type { ComposedServices } from '../../src/composition/create-app-services.ts';
import { runTuiApp } from '../../src/composition/run-tui-app.ts';
import { createNodeRunLogStore } from '../../src/replay-run-log/adapters/node-run-log-store.ts';
import { createRunLogService } from '../../src/replay-run-log/application/run-log-service.ts';
import { atomicWriteFile } from '../../src/script-library/adapters/atomic-write-file.ts';
import { BUNDLED_CHOICE } from './browser-fixtures.ts';
import { recordingOf } from './golden-recordings.ts';
import { clickEvent, fillEvent } from './redaction-rig.ts';

const runsRoot = process.argv[2] ?? '';
const lines = Number(process.argv[3] ?? '0');
/** Keeps the process alive until the signal comes. */
const IDLE_TICK_MS = 1000;

/** A terminal that accepts everything and shows nothing. */
class SilentTerminal extends EventEmitter {
  readonly isTTY = true;
  readonly columns = 80;
  readonly rows = 24;
  setRawMode(): void {
    // Nothing to switch: no real terminal is attached.
  }
  resume(): void {
    // Nothing to read.
  }
  pause(): void {
    // Nothing to read.
  }
  write(): boolean {
    return true;
  }
}

mkdirSync(path.join(runsRoot, 'demo'), { recursive: true });
const service = createRunLogService({
  store: createNodeRunLogStore({
    runsPathOf: (slug) => path.join(runsRoot, slug, 'runs'),
    atomicWrite: atomicWriteFile,
  }),
  now: () => new Date(),
});
const folder = await service.reserveRun('demo');
const paste = Array.from(
  { length: lines },
  (_, index) =>
    `2026-12-05,order-${String(index)},EUR,${String((index * 37) % 1000)}`,
).join('\n');

async function saveRunLog(): Promise<void> {
  if (folder === null) return;
  await service.recordRun(folder, {
    recording: recordingOf([fillEvent(paste), clickEvent()], {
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

const terminal = new SilentTerminal();
await runTuiApp({
  nodeVersion: process.versions.node,
  input: terminal,
  output: terminal,
  process,
  env: {},
  createServices: () =>
    ({ persistActiveRecording: saveRunLog }) as unknown as ComposedServices,
  runSession: (session) => {
    session.terminal.enter();
    setInterval(() => undefined, IDLE_TICK_MS);
    process.stdout.write('ready\n');
    return new Promise<void>(() => undefined);
  },
});
