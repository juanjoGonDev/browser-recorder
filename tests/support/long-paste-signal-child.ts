/**
 * A child process that, on a real SIGTERM, saves the run log of a recording
 * with a long paste through the real exit-after-saving deadline. It prints
 * `ready` once its handler is installed, then how the process left and what
 * the run folder holds.
 */
import { existsSync, mkdirSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { exitAfterSaving } from '../../src/composition/exit-after-saving.ts';
import { createNodeRunLogStore } from '../../src/replay-run-log/adapters/node-run-log-store.ts';
import { createRunLogService } from '../../src/replay-run-log/application/run-log-service.ts';
import { atomicWriteFile } from '../../src/script-library/adapters/atomic-write-file.ts';
import { BUNDLED_CHOICE } from './browser-fixtures.ts';
import { recordingOf } from './golden-recordings.ts';
import { clickEvent, fillEvent } from './redaction-rig.ts';

const runsRoot = process.argv[2] ?? '';
const lines = Number(process.argv[3] ?? '0');
const SAVE_DEADLINE_MS = 8_000;
const SIGTERM_EXIT_CODE = 143;
/** Keeps the process alive until the signal comes. */
const IDLE_TICK_MS = 1000;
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
  (_, index) => `2026-12-05,order-${index},EUR,${(index * 37) % 1000}`,
).join('\n');

const leave = exitAfterSaving({
  persist: async () => {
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
  },
  exit: (code) => {
    const files = folder === null ? [] : readdirSync(folder.path);
    const hasLog =
      folder !== null && existsSync(path.join(folder.path, 'run.json'));
    process.stdout.write(JSON.stringify({ code, files, hasLog }));
    process.exit(0);
  },
  deadlineMs: SAVE_DEADLINE_MS,
});
const idle = setInterval(() => undefined, IDLE_TICK_MS);
process.once('SIGTERM', () => {
  clearInterval(idle);
  leave(SIGTERM_EXIT_CODE);
});
process.stdout.write('ready\n');
