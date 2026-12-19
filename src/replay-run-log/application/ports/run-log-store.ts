/**
 * Where run folders live, addressed by recording slug and folder name. The
 * store never creates a recording's folder: a recording deleted while a replay
 * runs must not come back as an empty folder holding a log.
 */
export interface RunLogStore {
  /** Creates `runs/` without creating the recording's own folder. */
  makeRunsDirectory(slug: string): Promise<void>;
  /** Claims a folder name; `false` when it already exists. */
  makeFolder(slug: string, name: string): Promise<boolean>;
  /** Replaces `run.json` atomically; never creates a missing folder. */
  writeRunJson(slug: string, name: string, json: string): Promise<void>;
  /** The text of `run.json`; `null` when the run has none. */
  readRunJson(slug: string, name: string): Promise<string | null>;
  listFolders(slug: string): Promise<readonly string[]>;
  removeFolder(slug: string, name: string): Promise<void>;
  /** The absolute path of a run folder. */
  folderPath(slug: string, name: string): string;
}
