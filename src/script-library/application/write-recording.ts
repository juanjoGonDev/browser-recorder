import type { Recording } from '../../shared/domain/recording.ts';
import type { RecordingRepository } from './ports/recording-repository.ts';
import {
  didDocumentLand,
  PartialSaveError,
  revisionOf,
} from './recording-revision.ts';

export interface WriteDeps {
  readonly repository: RecordingRepository;
  readonly renderScript: (recording: Recording) => string;
  readonly now: () => Date;
}

const JSON_INDENT = 2;

/**
 * Stamps, renders and writes `recording.json` and `script.mjs` into `folder`.
 * Renders first, so a step that cannot render writes nothing. `base` is the
 * file as read: fields the loader does not know stay in it.
 */
export async function writeDocument(
  deps: WriteDeps,
  recording: Recording,
  where: {
    readonly folder: string;
    readonly base?: unknown;
    /** A stamp chosen by the caller, so it can name the revision it writes. */
    readonly at?: string;
  },
): Promise<{ recording: Recording; document: object }> {
  const { repository } = deps;
  const { folder, base } = where;
  const updatedAt = where.at ?? deps.now().toISOString();
  const stamped = { ...recording, updatedAt };
  const known = typeof base === 'object' && base !== null ? base : {};
  const document = { ...known, ...stamped };
  const scriptMjs = deps.renderScript(stamped);
  try {
    await repository.write(folder, {
      recordingJson: `${JSON.stringify(document, null, JSON_INDENT)}\n`,
      scriptMjs,
    });
  } catch (error) {
    const revision = revisionOf(document);
    if (!(await didDocumentLand(() => repository.read(folder), revision))) {
      throw error;
    }
    const committed = { folder, revision, recording: stamped };
    throw new PartialSaveError(error, committed);
  }
  return { recording: stamped, document };
}
