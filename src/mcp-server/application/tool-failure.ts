/**
 * A call that could not do its job. The message goes to the client; the
 * summary, from a fixed vocabulary, goes to the activity log.
 */
export class ToolFailure extends Error {
  readonly summary: string;

  constructor(message: string, summary: string) {
    super(message);
    this.summary = summary;
  }
}

export interface HandledCall {
  readonly structured: Readonly<Record<string, unknown>>;
  /** A known slug, a count or a run status: never an argument. */
  readonly summary: string;
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
