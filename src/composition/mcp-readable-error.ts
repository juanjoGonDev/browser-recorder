export function readableError(slug: string, error: unknown): Error {
  if (error instanceof SyntaxError) {
    return new Error(`The recording "${slug}" could not be read.`);
  }
  return error instanceof Error ? error : new Error(String(error));
}
