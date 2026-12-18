import type { Recording } from '../../shared/domain/recording.ts';
import type {
  HistoryEntry,
  HistoryTool,
  StoredEntry,
} from '../domain/history-entry.ts';
import type { StrictProblem } from '../domain/parse-events-strict.ts';
import { parseRecording } from '../domain/parse-recording.ts';
import type { StepDiff } from '../domain/step-diff.ts';
import { evaluateEdit, type Prepared } from './evaluate-edit.ts';
import type { RecordingHistory } from './ports/recording-history.ts';
import { withoutInputs } from './without-inputs.ts';
import { writeDocument, type WriteDeps } from './write-recording.ts';

export type { Prepared } from './evaluate-edit.ts';

export interface RecordingEditsDeps extends WriteDeps {
  readonly history: RecordingHistory;
  /** The label a client holds for a version of a recording. */
  readonly revisionOf: (recording: Recording) => string;
  /** Hides what a sensitive field holds, in the text of a diff. */
  readonly hiderOf: (recording: Recording) => (text: string) => string;
}

export interface EditRequest {
  readonly slug: string;
  /** The version the client read; anything else is stale. */
  readonly revision: string;
  /** Runs while the lock is held, against the version on disk. */
  readonly prepare: (current: Recording) => Prepared;
}

export interface EditAuthor {
  readonly client: string;
  readonly note: string;
}

export type CheckOutcome =
  | { readonly kind: 'stale'; readonly revision: string }
  | {
      readonly kind: 'invalid';
      readonly revision: string;
      readonly problems: readonly StrictProblem[];
      readonly warnings: readonly string[];
    }
  | {
      readonly kind: 'valid';
      readonly revision: string;
      readonly warnings: readonly string[];
      readonly diff: StepDiff;
    };

export type ReplaceOutcome =
  | Exclude<CheckOutcome, { readonly kind: 'valid' }>
  | {
      readonly kind: 'updated';
      readonly revision: string;
      readonly warnings: readonly string[];
      readonly diff: StepDiff;
    };

export type RefusalReason = 'nothing-to-undo' | 'changed-since' | 'not-yours';

export type UndoOutcome =
  | {
      readonly kind: 'undone';
      readonly revision: string;
      readonly diff: StepDiff;
    }
  | { readonly kind: 'refused'; readonly reason: RefusalReason };

/** One row of the Changes view. */
export interface ChangeSummary {
  readonly slug: string;
  readonly file: string;
  readonly at: string;
  readonly client: string;
  readonly tool: HistoryTool;
  readonly changed: number;
  readonly note: string;
  readonly diff: readonly string[];
}

export interface RecordingEdits {
  /** Everything `replace` checks, writing nothing. */
  check(request: EditRequest): Promise<CheckOutcome>;
  replace(request: EditRequest, author: EditAuthor): Promise<ReplaceOutcome>;
  /** Puts back the version before `client`'s newest change, if untouched since. */
  undo(slug: string, client: string): Promise<UndoOutcome>;
  /** Puts back the version before the entry: the owner's call, no revision rule. */
  restore(slug: string, file: string): Promise<{ readonly revision: string }>;
  /** Newest first across recordings. */
  changes(limit: number): Promise<readonly ChangeSummary[]>;
}

interface Stored {
  readonly content: unknown;
  readonly current: Recording;
  readonly revision: string;
}

interface Commit {
  readonly slug: string;
  readonly stored: Stored;
  readonly candidate: Recording;
  readonly entry: Pick<
    HistoryEntry,
    'tool' | 'client' | 'note' | 'diff' | 'changed' | 'undoes'
  >;
}

const RESTORE_CLIENT = 'TUI';
const NO_LONGER_THERE = 'That change is no longer in the history.';

class StoredRecordingEdits implements RecordingEdits {
  private readonly deps: RecordingEditsDeps;

  constructor(deps: RecordingEditsDeps) {
    this.deps = deps;
  }

  check(request: EditRequest): Promise<CheckOutcome> {
    return this.locked(request.slug, async () => {
      const stored = await this.read(request.slug);
      if (stored.revision !== request.revision) return stale(stored);
      const result = evaluateEdit(
        this.deps,
        stored.current,
        request.prepare(stored.current),
      );
      if (result.kind === 'invalid')
        return { ...result, revision: stored.revision };
      const { warnings, diff } = result;
      return { kind: 'valid', revision: stored.revision, warnings, diff };
    });
  }

  replace(request: EditRequest, author: EditAuthor): Promise<ReplaceOutcome> {
    return this.locked(request.slug, async () => {
      const stored = await this.read(request.slug);
      if (stored.revision !== request.revision) return stale(stored);
      const result = evaluateEdit(
        this.deps,
        stored.current,
        request.prepare(stored.current),
      );
      if (result.kind === 'invalid')
        return { ...result, revision: stored.revision };
      const { diff, warnings } = result;
      const entry = {
        tool: 'update',
        ...author,
        diff: diff.lines,
        changed: diff.changed,
      } as const;
      const revision = await this.commit({
        slug: request.slug,
        stored,
        candidate: result.candidate,
        entry,
      });
      return { kind: 'updated', revision, warnings, diff };
    });
  }

  undo(slug: string, client: string): Promise<UndoOutcome> {
    return this.locked(slug, async () => {
      const stored = await this.read(slug);
      const entries = await this.deps.history.list(slug);
      const live = liveChange(entries);
      const head = entries[0];
      if (live === null || head === undefined)
        return refused('nothing-to-undo');
      if (head.entry.toRevision !== stored.revision)
        return refused('changed-since');
      if (live.entry.tool !== 'update' || live.entry.client !== client) {
        return refused('not-yours');
      }
      const done = await this.putBack(slug, stored, {
        entry: live,
        tool: 'undo',
        client,
      });
      return { kind: 'undone', ...done };
    });
  }

  restore(slug: string, file: string): Promise<{ readonly revision: string }> {
    return this.locked(slug, async () => {
      const stored = await this.read(slug);
      const entries = await this.deps.history.list(slug);
      const chosen = entries.find((one) => one.file === file);
      if (chosen === undefined) throw new Error(NO_LONGER_THERE);
      const done = await this.putBack(slug, stored, {
        entry: chosen,
        tool: 'restore',
        client: RESTORE_CLIENT,
      });
      return { revision: done.revision };
    });
  }

  async changes(limit: number): Promise<readonly ChangeSummary[]> {
    const { repository, history } = this.deps;
    const rows: ChangeSummary[] = [];
    for (const slug of await repository.listSlugs()) {
      for (const { file, entry } of await history.list(slug)) {
        const { at, client, tool, changed, note, diff } = entry;
        rows.push({ slug, file, at, client, tool, changed, note, diff });
      }
    }
    rows.sort((a, b) => b.at.localeCompare(a.at));
    return rows.slice(0, limit);
  }

  private locked<T>(slug: string, work: () => Promise<T>): Promise<T> {
    return this.deps.repository.withLock(slug, work);
  }

  private async read(slug: string): Promise<Stored> {
    const content = await this.deps.repository.read(slug);
    const current = parseRecording(content);
    return { content, current, revision: this.deps.revisionOf(current) };
  }

  /** Writes `entry.before` back over the current steps and inputs. */
  private async putBack(
    slug: string,
    stored: Stored,
    undoing: { entry: StoredEntry; tool: 'undo' | 'restore'; client: string },
  ): Promise<{ revision: string; diff: StepDiff }> {
    const { before } = undoing.entry.entry;
    const result = evaluateEdit(this.deps, stored.current, {
      kind: 'ready',
      events: before.events,
      inputs: before.inputs,
      durationMs: before.durationMs,
      warnings: [],
    });
    if (result.kind === 'invalid') {
      throw new Error(
        `That version cannot be put back: ${result.problems[0]?.path ?? 'events'} ${result.problems[0]?.message ?? ''}`.trim(),
      );
    }
    const { diff } = result;
    const entry = {
      tool: undoing.tool,
      client: undoing.client,
      note: '',
      diff: diff.lines,
      changed: diff.changed,
      ...(undoing.tool === 'undo' ? { undoes: undoing.entry.file } : {}),
    } as const;
    const revision = await this.commit({
      slug,
      stored,
      candidate: result.candidate,
      entry,
    });
    return { revision, diff };
  }

  /** The history entry first, then the files: a failed write keeps the entry. */
  private async commit(commit: Commit): Promise<string> {
    const { deps } = this;
    const { slug, stored, candidate } = commit;
    const at = deps.now().toISOString();
    const toRevision = deps.revisionOf({ ...candidate, updatedAt: at });
    const { current } = stored;
    await deps.history.add(slug, {
      version: 1,
      at,
      fromRevision: stored.revision,
      toRevision,
      before: {
        events: current.events,
        inputs: current.inputs ?? [],
        durationMs: current.durationMs,
      },
      ...commit.entry,
    });
    await writeDocument(deps, candidate, {
      folder: slug,
      base: withoutInputs(stored.content),
      at,
    });
    return toRevision;
  }
}

function stale(stored: Stored): { kind: 'stale'; revision: string } {
  return { kind: 'stale', revision: stored.revision };
}

function refused(reason: RefusalReason): UndoOutcome {
  return { kind: 'refused', reason };
}

/** The newest change that no later undo names: what the recording holds now. */
function liveChange(entries: readonly StoredEntry[]): StoredEntry | null {
  const undone = new Set<string>();
  for (const stored of entries) {
    const { entry } = stored;
    if (entry.tool === 'undo' && entry.undoes !== undefined) {
      undone.add(entry.undoes);
    } else if (!undone.has(stored.file)) {
      return stored;
    }
  }
  return null;
}

export function createRecordingEdits(deps: RecordingEditsDeps): RecordingEdits {
  return new StoredRecordingEdits(deps);
}
