import type { Recording } from '../../src/shared/domain/recording.ts';
import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';
import { recordingOf } from './golden-recordings.ts';
import type { RecordingEditor } from '../../src/mcp-server/application/ports/recording-editor.ts';
import type { RecordingHistory } from '../../src/script-library/application/ports/recording-history.ts';
import type { RecordingEdits } from '../../src/script-library/application/recording-edits.ts';
import type {
  HistoryEntry,
  StoredEntry,
} from '../../src/script-library/domain/history-entry.ts';

const UNUSED = (): Promise<never> => Promise.reject(new Error('unused'));

/** A `RecordingEditor` for tests that never edit. */
export const unusedEditor: RecordingEditor = {
  validate: UNUSED,
  update: UNUSED,
  undo: UNUSED,
};

/** A history that is always empty, for a screen that never lists changes. */
export const NO_EDITS: Pick<RecordingEdits, 'changes' | 'restore'> = {
  changes: () => Promise.resolve([]),
  restore: () => Promise.resolve({ revision: 'r' }),
};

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

export const SECRET = 'hunter2-s3cret';

const field = (label: string, description = label) =>
  ({
    locator: { kind: 'label', text: label },
    nth: null,
    framePath: [],
    description,
  }) as const;

export function fillOf(
  label: string,
  value: string,
  over: Partial<Extract<RecordingEvent, { kind: 'fill' }>> = {},
): RecordingEvent {
  return {
    kind: 'fill',
    offsetMs: 0,
    pageId: 'page1',
    target: field(label),
    value,
    isSensitive: false,
    ...over,
  };
}

/**
 * A login on one site: a URL with a query (step 0), a user name (1), a
 * password (2), a field whose label echoes the password (3), a visit to
 * another site (4) and a fill there (5).
 */
export function loginRecording(): Recording {
  return recordingOf([
    {
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url: 'https://bank.test/login?next=/home',
    },
    fillOf('User', 'ana'),
    fillOf('Password', SECRET, { isSensitive: true }),
    {
      kind: 'click',
      offsetMs: 10,
      pageId: 'page1',
      target: field('Show', `reveal ${SECRET}`),
      button: 'left',
      modifiers: [],
    },
    { kind: 'goto', offsetMs: 20, pageId: 'page1', url: 'https://other.test/' },
    fillOf('Search', 'cats'),
  ]);
}
