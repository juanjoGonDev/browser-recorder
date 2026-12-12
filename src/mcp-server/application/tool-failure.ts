/**
 * A call that could not do its job. The message goes to the client; the
 * summary, from a fixed vocabulary, goes to the activity log.
 */
export class ToolFailure extends Error {
  readonly summary: string;
  /** What a client needs to fix the call and retry; never a stored value. */
  readonly details: Readonly<Record<string, unknown>> | undefined;

  constructor(
    message: string,
    summary: string,
    details?: Readonly<Record<string, unknown>>,
  ) {
    super(message);
    this.summary = summary;
    this.details = details;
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
