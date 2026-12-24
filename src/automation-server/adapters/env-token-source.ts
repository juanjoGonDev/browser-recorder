import { readFileSync } from 'node:fs';

export const TOKEN_ENV = 'BROWSER_RECORDER_SERVER_TOKEN';
export const TOKEN_FILE_ENV = 'BROWSER_RECORDER_SERVER_TOKEN_FILE';
export const MIN_TOKEN_LENGTH = 16;

function fileToken(path: string, readText: (path: string) => string): string {
  try {
    return readText(path);
  } catch {
    return '';
  }
}

/** From the environment or a file, never argv; `null` when unusable. */
export function readServerToken(
  env: Readonly<Record<string, string | undefined>>,
  readText: (path: string) => string = (path) => readFileSync(path, 'utf8'),
): string | null {
  const path = env[TOKEN_FILE_ENV];
  const raw =
    env[TOKEN_ENV] ?? (path === undefined ? '' : fileToken(path, readText));
  const token = raw.trim();
  return token.length >= MIN_TOKEN_LENGTH ? token : null;
}
