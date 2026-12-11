import type { Recording } from '../../src/shared/domain/recording.ts';
import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';
import { recordingOf } from './golden-recordings.ts';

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
