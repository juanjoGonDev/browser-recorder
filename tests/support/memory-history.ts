import type { RecordingHistory } from '../../src/script-library/application/ports/recording-history.ts';
import type {
  HistoryEntry,
  StoredEntry,
} from '../../src/script-library/domain/history-entry.ts';

const KEEP = 20;
const SEQUENCE_DIGITS = 4;

/** An in-memory `RecordingHistory`: entries per slug, oldest first. */
export class MemoryHistory implements RecordingHistory {
  readonly entries = new Map<string, StoredEntry[]>();
  private sequence = 0;

  add(slug: string, entry: HistoryEntry): Promise<void> {
    this.sequence += 1;
    const file = `${String(this.sequence).padStart(SEQUENCE_DIGITS, '0')}.json`;
    const kept = [...(this.entries.get(slug) ?? []), { file, entry }];
    this.entries.set(slug, kept.slice(-KEEP));
    return Promise.resolve();
  }

  list(slug: string): Promise<readonly StoredEntry[]> {
    return Promise.resolve([...(this.entries.get(slug) ?? [])].reverse());
  }
}
