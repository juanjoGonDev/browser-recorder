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
