import type { HistoryEntry, StoredEntry } from '../../domain/history-entry.ts';

/** The previous versions of each recording, kept inside its folder. */
export interface RecordingHistory {
  /** Writes the entry and deletes all but the newest 20. */
  add(slug: string, entry: HistoryEntry): Promise<void>;
  /** Newest first; a damaged entry is skipped, never thrown. */
  list(slug: string): Promise<readonly StoredEntry[]>;
}
