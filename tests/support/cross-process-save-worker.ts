import { existsSync, writeFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

import { createFileSystemRecordingRepository } from '../../src/script-library/adapters/file-system-recording-repository.ts';
import { createLibraryService } from '../../src/script-library/application/library-service.ts';

/**
 * One editor process: opens a recording, waits for the start signal and saves
 * it with `dropped` steps removed from the end. Prints `{ isOk, message }`.
 * Usage: <root> <folder> <startSignalFile> <dropped>
 */
const [root = '', folder = '', startSignal = '', dropped = '1'] =
  process.argv.slice(2);
const POLL_MS = 5;

const service = createLibraryService({
  repository: createFileSystemRecordingRepository({ root }),
  renderScript: () => '// script\n',
  now: () => new Date(),
});
const opened = await service.openForEdit(folder);
writeFileSync(`${startSignal}.${dropped}.ready`, '');
while (!existsSync(startSignal)) await sleep(POLL_MS);
const events = opened.recording.events.slice(
  0,
  opened.recording.events.length - Number(dropped),
);
const outcome = await service
  .saveSteps(opened, { events, durationMs: opened.recording.durationMs })
  .then(
    () => ({ isOk: true, message: '' }),
    (error: unknown) => ({
      isOk: false,
      message: error instanceof Error ? error.message : String(error),
    }),
  );
process.stdout.write(JSON.stringify(outcome));
