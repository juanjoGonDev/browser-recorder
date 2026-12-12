/** A save rewrites the inputs, so the file's old ones must not survive it. */
export function withoutInputs(document: unknown): unknown {
  if (typeof document !== 'object' || document === null) return document;
  return Object.fromEntries(
    Object.entries(document).filter(([key]) => key !== 'inputs'),
  );
}
