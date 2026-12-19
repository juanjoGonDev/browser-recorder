import { sanitize } from '../../shared/domain/terminal-text.ts';

export type ActivityOutcome = 'ok' | 'denied' | 'error';

/**
 * One tool call as the owner sees it later. It never holds an argument or an
 * error text: the summary comes from a fixed vocabulary.
 */
export interface ActivityEntry {
  readonly at: string;
  readonly client: string;
  readonly tool: string;
  readonly outcome: ActivityOutcome;
  readonly summary: string | null;
}

const OUTCOMES: readonly ActivityOutcome[] = ['ok', 'denied', 'error'];
const MAX_TEXT_LENGTH = 120;

export function serializeEntry(entry: ActivityEntry): string {
  return JSON.stringify(entry);
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function shown(text: string): string {
  return sanitize(text).slice(0, MAX_TEXT_LENGTH);
}

function readEntry(value: unknown): ActivityEntry | null {
  if (!isRecord(value)) return null;
  const { at, client, tool, summary } = value;
  const outcome = OUTCOMES.find((known) => known === value['outcome']);
  const isText = [at, client, tool].every((field) => typeof field === 'string');
  const isSummary = summary === null || typeof summary === 'string';
  if (!isText || !isSummary || outcome === undefined) return null;
  return {
    at: shown(String(at)),
    client: shown(String(client)),
    tool: shown(String(tool)),
    outcome,
    summary: summary === null ? null : shown(summary),
  };
}

function parseLine(line: string): ActivityEntry | null {
  try {
    return readEntry(JSON.parse(line));
  } catch {
    return null;
  }
}

/** The newest `limit` entries, oldest first; a torn or foreign line is skipped. */
export function parseEntries(
  text: string,
  limit: number,
): readonly ActivityEntry[] {
  const entries = text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map(parseLine)
    .filter((entry) => entry !== null);
  return entries.slice(Math.max(0, entries.length - limit));
}
