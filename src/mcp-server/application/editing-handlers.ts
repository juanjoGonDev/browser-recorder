import type {
  EditAuthor,
  EditProposal,
  RecordingEditor,
  UndoResult,
} from './ports/recording-editor.ts';
import { ToolFailure, messageOf, type HandledCall } from './tool-failure.ts';

const RESTORE_HINT = 'The owner can restore any version in the TUI.';
const REFUSALS: Readonly<
  Record<Extract<UndoResult, { kind: 'refused' }>['reason'], string>
> = {
  'nothing-to-undo': `There is no change by this client to undo. ${RESTORE_HINT}`,
  'changed-since': `The recording changed after this client's last change, so undoing it would lose that work. ${RESTORE_HINT}`,
  'not-yours': `The newest change was not made by this client, so it is not undone. ${RESTORE_HINT}`,
};

function plural(count: number, word: string): string {
  return `${String(count)} ${word}${count === 1 ? '' : 's'}`;
}

function stale(slug: string, revision: string): ToolFailure {
  return new ToolFailure(
    `The recording changed since you read it: it is now at revision ${revision}. Read it again with get_recording and redo the change. Nothing was written.`,
    `${slug}: stale`,
    { isStale: true, revision },
  );
}

/** The first problem in the message, so a plain-text client can act on it. */
function invalid(
  slug: string,
  found: Extract<
    Awaited<ReturnType<RecordingEditor['update']>>,
    { kind: 'invalid' }
  >,
): ToolFailure {
  const [first] = found.problems;
  const count = plural(found.problems.length, 'problem');
  const where =
    first === undefined ? '' : ` First: ${first.path} ${first.message}.`;
  const { revision, problems, warnings } = found;
  return new ToolFailure(
    `The proposal has ${count}.${where} Nothing was written.`,
    `${slug}: invalid, ${count}`,
    { isValid: false, revision, problems, warnings },
  );
}

function failed(slug: string, what: string, error: unknown): ToolFailure {
  return new ToolFailure(messageOf(error), `${slug}: could not be ${what}`);
}

export async function validateCall(
  editor: RecordingEditor,
  slug: string,
  proposal: EditProposal,
): Promise<HandledCall> {
  const result = await editor
    .validate(slug, proposal)
    .catch((error: unknown) => {
      throw failed(slug, 'checked', error);
    });
  if (result.kind === 'stale') throw stale(slug, result.revision);
  const { isValid, revision, problems, warnings, diff } = result;
  const verdict = isValid
    ? 'valid'
    : `invalid, ${plural(problems.length, 'problem')}`;
  return {
    structured: { isValid, revision, problems, warnings, diff },
    summary: `${slug}: ${verdict}`,
  };
}

export async function updateCall(
  editor: RecordingEditor,
  slug: string,
  proposal: EditProposal & EditAuthor,
): Promise<HandledCall> {
  const result = await editor.update(slug, proposal).catch((error: unknown) => {
    throw failed(slug, 'updated', error);
  });
  if (result.kind === 'stale') throw stale(slug, result.revision);
  if (result.kind === 'invalid') throw invalid(slug, result);
  const { revision, warnings, diff } = result;
  return {
    structured: { revision, warnings, diff },
    summary: `${slug}: updated, ${String(diff.changed)} changed`,
  };
}

export async function undoCall(
  editor: RecordingEditor,
  slug: string,
  client: string,
): Promise<HandledCall> {
  const result = await editor.undo(slug, client).catch((error: unknown) => {
    throw failed(slug, 'undone', error);
  });
  if (result.kind === 'refused') {
    throw new ToolFailure(REFUSALS[result.reason], `${slug}: undo refused`);
  }
  return {
    structured: { revision: result.revision, diff: result.diff },
    summary: `${slug}: undone`,
  };
}
