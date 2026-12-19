import { createHash } from 'node:crypto';

import type {
  DiffView,
  EditAuthor,
  EditProposal,
  RecordingEditor,
  UndoResult,
  UpdateResult,
  ValidationResult,
} from '../mcp-server/application/ports/recording-editor.ts';
import { hiderOf } from '../mcp-server/domain/masked-fields.ts';
import { resolveMasked } from '../mcp-server/domain/resolve-masked.ts';
import { generateScript } from '../script-generation/domain/generate-script.ts';
import { createFileSystemHistory } from '../script-library/adapters/file-system-history.ts';
import { createFileSystemRecordingRepository } from '../script-library/adapters/file-system-recording-repository.ts';
import type { Prepared } from '../script-library/application/evaluate-edit.ts';
import {
  createRecordingEdits,
  type RecordingEdits,
} from '../script-library/application/recording-edits.ts';
import type { Recording } from '../shared/domain/recording.ts';
import { RecordingFormatError } from '../shared/domain/recording-format-error.ts';

const REVISION_LENGTH = 16;

/**
 * The first 16 hex characters of the SHA-256 of the recording as parsed: the
 * content an edit made from a view is checked against.
 */
export function revisionOf(recording: Recording): string {
  return createHash('sha256')
    .update(JSON.stringify(recording))
    .digest('hex')
    .slice(0, REVISION_LENGTH);
}

/** The edits service over the recordings folder, as the TUI and the server use it. */
export function createProductionEdits(recordingsRoot: string): RecordingEdits {
  return createRecordingEdits({
    repository: createFileSystemRecordingRepository({ root: recordingsRoot }),
    history: createFileSystemHistory({ root: recordingsRoot }),
    renderScript: generateScript,
    now: () => new Date(),
    revisionOf,
    hiderOf,
  });
}

/**
 * An error can quote a file, a path or a typed value: the client gets only
 * what is known to be safe.
 */
function safeError(slug: string, error: unknown): Error {
  const message = error instanceof Error ? error.message : '';
  if (error instanceof RecordingFormatError) return error;
  if (message.includes('locked by another browser-recorder process')) {
    return new Error(
      'The recording is being written by another browser-recorder process; try again in a moment.',
    );
  }
  const reason = error instanceof SyntaxError ? 'read' : 'edited';
  return new Error(`The recording "${slug}" could not be ${reason}.`);
}

/** Puts the stored values back, then hands the proposal to the library. */
function prepare(proposal: EditProposal): (current: Recording) => Prepared {
  return (current) => {
    const resolved = resolveMasked(current, proposal);
    const { problems, warnings } = resolved;
    if (problems.length > 0) return { kind: 'invalid', problems, warnings };
    const { events, inputs } = resolved;
    return { kind: 'ready', events, inputs, warnings };
  };
}

function viewOf(diff: DiffView): DiffView {
  return { lines: diff.lines, changed: diff.changed };
}

function request(slug: string, proposal: EditProposal) {
  return { slug, revision: proposal.revision, prepare: prepare(proposal) };
}

class LibraryEditor implements RecordingEditor {
  private readonly edits: RecordingEdits;

  constructor(edits: RecordingEdits) {
    this.edits = edits;
  }

  async validate(
    slug: string,
    proposal: EditProposal,
  ): Promise<ValidationResult> {
    const outcome = await this.edits
      .check(request(slug, proposal))
      .catch((error: unknown) => {
        throw safeError(slug, error);
      });
    if (outcome.kind === 'stale') return outcome;
    const { revision, warnings } = outcome;
    if (outcome.kind === 'invalid') {
      const { problems } = outcome;
      const diff = { lines: [], changed: 0 };
      return {
        kind: 'checked',
        isValid: false,
        revision,
        problems,
        warnings,
        diff,
      };
    }
    const diff = viewOf(outcome.diff);
    return {
      kind: 'checked',
      isValid: true,
      revision,
      problems: [],
      warnings,
      diff,
    };
  }

  async update(
    slug: string,
    proposal: EditProposal & EditAuthor,
  ): Promise<UpdateResult> {
    const { client, note } = proposal;
    const outcome = await this.edits
      .replace(request(slug, proposal), { client, note })
      .catch((error: unknown) => {
        throw safeError(slug, error);
      });
    if (outcome.kind === 'updated') {
      const { revision, warnings } = outcome;
      return {
        kind: 'updated',
        revision,
        warnings,
        diff: viewOf(outcome.diff),
      };
    }
    return outcome;
  }

  async undo(slug: string, client: string): Promise<UndoResult> {
    const outcome = await this.edits
      .undo(slug, client)
      .catch((error: unknown) => {
        throw safeError(slug, error);
      });
    if (outcome.kind === 'refused') return outcome;
    return {
      kind: 'undone',
      revision: outcome.revision,
      diff: viewOf(outcome.diff),
    };
  }
}

export function createMcpEditor(edits: RecordingEdits): RecordingEditor {
  return new LibraryEditor(edits);
}

export function createProductionMcpEditor(
  recordingsRoot: string,
): RecordingEditor {
  return createMcpEditor(createProductionEdits(recordingsRoot));
}
