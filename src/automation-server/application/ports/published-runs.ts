export interface PublishedScript {
  readonly slug: string;
  readonly name: string;
  readonly inputs: readonly unknown[];
  readonly results: readonly unknown[];
}

export type RunReply =
  /** Any terminal run; the envelope says how it went. */
  | { readonly kind: 'done'; readonly envelope: unknown }
  | { readonly kind: 'invalid'; readonly message: string }
  | { readonly kind: 'unknown' | 'unavailable' };

/** The recordings the operator published, and nothing else. */
export interface PublishedRuns {
  list(): Promise<readonly PublishedScript[]>;
  describe(slug: string): Promise<PublishedScript | null>;
  run(
    slug: string,
    input: Readonly<Record<string, unknown>>,
    signal: AbortSignal,
  ): Promise<RunReply>;
}

export interface Clock {
  now(): number;
}
