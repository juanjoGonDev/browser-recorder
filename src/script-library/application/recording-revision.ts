/** The file's content as read; formatting alone is not a change. */
export function revisionOf(content: unknown): string {
  return JSON.stringify(content);
}

/** The content without its save stamp, which every save renews. */
export function unstamped(content: unknown): string {
  if (typeof content !== 'object' || content === null) return '';
  return JSON.stringify(
    Object.fromEntries(
      Object.entries(content).filter(([key]) => key !== 'updatedAt'),
    ),
  );
}

/**
 * A save whose `recording.json` landed and whose `script.mjs` did not. The
 * file already holds `committed`, so a caller keeps it as its base until a
 * retry brings the two files back in agreement.
 */
export class PartialSaveError<Committed> extends Error {
  readonly committed: Committed;

  constructor(cause: unknown, committed: Committed) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = 'PartialSaveError';
    this.committed = committed;
  }
}

/** Whether the file now reads as the document a failed write meant to leave. */
export async function didDocumentLand(
  read: () => Promise<unknown>,
  revision: string,
): Promise<boolean> {
  try {
    return JSON.stringify(await read()) === revision;
  } catch {
    return false;
  }
}
