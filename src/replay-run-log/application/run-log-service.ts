import { buildRunLog } from '../domain/build-run-log.ts';
import type { RunLogInput } from '../domain/run-log.ts';
import {
  isRunFolderName,
  runFolderNames,
  selectRunsToRemove,
} from '../domain/run-folder-name.ts';
import {
  summarizeRunLog,
  type RunLogSummary,
} from '../domain/summarize-run-log.ts';
import type { RunLogStore } from './ports/run-log-store.ts';

/** A folder this replay owns: where its evidence and its log go. */
export interface RunFolder {
  readonly slug: string;
  readonly name: string;
  readonly path: string;
  readonly startedAt: Date;
}

export interface RecordedRun {
  /** A secret-free sentence when the log could not be saved, else `null`. */
  readonly warning: string | null;
}

/** The newest saved run of a recording. */
export interface LatestRun {
  readonly name: string;
  readonly path: string;
  readonly summary: RunLogSummary;
}

/** What the replay knows only once it ended; the service adds the timing. */
export type FinishedRun = Omit<RunLogInput, 'startedAt' | 'durationMs'>;

export interface RunLogService {
  /** Claims the folder of a replay about to spawn; `null` when it cannot. */
  reserveRun(slug: string): Promise<RunFolder | null>;
  /** Removes a reserved folder of a replay that never started. Never throws. */
  discardRun(folder: RunFolder): Promise<void>;
  /** Writes `run.json`, then prunes old runs. Never throws. */
  recordRun(folder: RunFolder, run: FinishedRun): Promise<RecordedRun>;
  /** The newest run whose log reads back; `null` when none does. Never throws. */
  latestRun(slug: string): Promise<LatestRun | null>;
}

export interface RunLogServiceDeps {
  readonly store: RunLogStore;
  readonly now: () => Date;
}

const SAVE_FAILED = 'The run log could not be saved';

function failureWord(error: unknown): string {
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' && /^[A-Z0-9_]{1,24}$/u.test(code)
    ? ` (${code})`
    : '';
}

export function createRunLogService(deps: RunLogServiceDeps): RunLogService {
  return new DefaultRunLogService(deps);
}

class DefaultRunLogService implements RunLogService {
  private readonly store: RunLogStore;
  private readonly now: () => Date;

  constructor(deps: RunLogServiceDeps) {
    this.store = deps.store;
    this.now = deps.now;
  }

  async reserveRun(slug: string): Promise<RunFolder | null> {
    const startedAt = this.now();
    try {
      await this.store.makeRunsDirectory(slug);
      const name = await this.claim(slug, startedAt);
      if (name === null) return null;
      const path = this.store.folderPath(slug, name);
      return { slug, name, path, startedAt };
    } catch {
      return null;
    }
  }

  async discardRun(folder: RunFolder): Promise<void> {
    await this.store
      .removeFolder(folder.slug, folder.name)
      .catch(() => undefined);
  }

  async recordRun(folder: RunFolder, run: FinishedRun): Promise<RecordedRun> {
    const warning = await this.write(folder, run);
    // Pruning also runs after a failure: evidence must never pile up unbounded.
    await this.prune(folder);
    return { warning };
  }

  async latestRun(slug: string): Promise<LatestRun | null> {
    const names = await this.store.listFolders(slug).catch(() => []);
    const newestFirst = names.filter(isRunFolderName).sort().reverse();
    for (const name of newestFirst) {
      const summary = await this.readSummary(slug, name);
      if (summary !== null) {
        return { name, path: this.store.folderPath(slug, name), summary };
      }
    }
    return null;
  }

  /** A run still being written, or a damaged log, is skipped. */
  private async readSummary(
    slug: string,
    name: string,
  ): Promise<RunLogSummary | null> {
    try {
      const text = await this.store.readRunJson(slug, name);
      return text === null ? null : summarizeRunLog(JSON.parse(text));
    } catch {
      return null;
    }
  }

  private async write(
    folder: RunFolder,
    run: FinishedRun,
  ): Promise<string | null> {
    try {
      const log = buildRunLog({
        ...run,
        startedAt: folder.startedAt,
        durationMs: this.now().getTime() - folder.startedAt.getTime(),
      });
      const json = `${JSON.stringify(log, null, 2)}\n`;
      await this.store.writeRunJson(folder.slug, folder.name, json);
      return null;
    } catch (error) {
      return `${SAVE_FAILED}${failureWord(error)}.`;
    }
  }

  private async claim(slug: string, startedAt: Date): Promise<string | null> {
    for (const name of runFolderNames(startedAt)) {
      if (await this.store.makeFolder(slug, name)) return name;
    }
    return null;
  }

  private async prune(folder: RunFolder): Promise<void> {
    try {
      const names = await this.store.listFolders(folder.slug);
      for (const name of selectRunsToRemove(names, folder.name)) {
        await this.store.removeFolder(folder.slug, name).catch(() => undefined);
      }
    } catch {
      // Retention is housekeeping: it never changes a replay's result.
    }
  }
}
