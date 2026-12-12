import { randomUUID } from 'node:crypto';
import { dirname, join } from 'node:path';

import type { Recording } from '../shared/domain/recording.ts';
import {
  launchReplay,
  type LaunchedReplay,
  type ReplayLaunchDeps,
  type ReplayLaunchOptions,
} from './launch-replay.ts';

/** The script an inspection runs lives apart from the recording's own. */
export interface ScriptFiles {
  write(path: string, text: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** Deletes the scripts an interrupted inspection left in a folder. */
  removeStale(directory: string): Promise<void>;
}

export interface InspectLaunch {
  readonly slug: string;
  readonly recording: Recording;
  /** A script that stops before a step: see `generateScript`. */
  readonly script: string;
  readonly options: ReplayLaunchOptions;
}

/**
 * Runs an inspection script through the same launch path as a replay. It
 * sits next to the recording's own script because only there does `patchright`
 * resolve. The run keeps no folder, so the last run stays the last replay,
 * and the script is deleted once the browser's profile copy is.
 */
export async function launchInspection(
  deps: ReplayLaunchDeps,
  run: InspectLaunch,
  files: ScriptFiles,
): Promise<LaunchedReplay> {
  const { slug, recording, script, options } = run;
  const folder = dirname(deps.replay.scriptPathOf(slug));
  const path = join(folder, `inspect-${randomUUID()}.mjs`);
  await files.removeStale(folder);
  await files.write(path, script);
  const remove = (): Promise<void> => files.remove(path).catch(() => undefined);
  try {
    const launched = await launchReplay(
      {
        ...deps,
        library: { regenerateScript: () => Promise.resolve(recording) },
        replay: { ...deps.replay, scriptPathOf: () => path, runLog: undefined },
      },
      slug,
      options,
    );
    return { ...launched, released: launched.released.finally(remove) };
  } catch (error) {
    await remove();
    throw error;
  }
}
