import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import type { InputDeclaration } from '../../shared/domain/recording-inputs.ts';

export const HISTORY_KEEP = 20;
const HISTORY_VERSION = 1;
const TOOLS: readonly unknown[] = ['update', 'undo', 'restore'];

export type HistoryTool = 'update' | 'undo' | 'restore';

/** What a write replaced; the same plaintext as `recording.json` holds. */
export interface HistoryEntry {
  readonly version: 1;
  readonly at: string;
  /** The MCP client's name, or `TUI` for a restore. */
  readonly client: string;
  readonly tool: HistoryTool;
  readonly fromRevision: string;
  readonly toRevision: string;
  readonly note: string;
  readonly changed: number;
  readonly diff: readonly string[];
  /** Read again by the loader before a restore puts it back. */
  readonly before: {
    readonly events: readonly RecordingEvent[];
    readonly inputs: readonly InputDeclaration[];
    readonly durationMs: number;
  };
  /** The file name of the entry an undo undid. */
  readonly undoes?: string;
}

/** An entry and the file it was read from. */
export interface StoredEntry {
  readonly file: string;
  readonly entry: HistoryEntry;
}

type Fields = Readonly<Record<string, unknown>>;

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isTextList(value: unknown): boolean {
  return (
    Array.isArray(value) && value.every((item) => typeof item === 'string')
  );
}

function isBefore(value: unknown): value is HistoryEntry['before'] {
  return (
    isFields(value) &&
    Array.isArray(value['events']) &&
    Array.isArray(value['inputs']) &&
    typeof value['durationMs'] === 'number'
  );
}

function isCount(value: unknown): boolean {
  return Number.isInteger(value) && Number(value) >= 0;
}

/** `null` for anything damaged or written by a newer version: skipped, never thrown. */
export function parseHistoryEntry(raw: unknown): HistoryEntry | null {
  if (!isFields(raw) || raw['version'] !== HISTORY_VERSION) return null;
  const texts = ['at', 'client', 'fromRevision', 'toRevision', 'note'];
  const isShaped =
    texts.every((key) => typeof raw[key] === 'string') &&
    TOOLS.includes(raw['tool']) &&
    isCount(raw['changed']) &&
    isTextList(raw['diff']) &&
    isBefore(raw['before']);
  if (!isShaped) return null;
  const undoes = raw['undoes'];
  const entry = raw as unknown as HistoryEntry;
  return typeof undoes === 'string' ? { ...entry, undoes } : entry;
}
