import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';
import type { Recording } from '../../src/shared/domain/recording.ts';
import { recordingOf } from './golden-recordings.ts';

export function resultRecording(
  url: string,
  steps: readonly RecordingEvent[],
): Recording {
  const lead: RecordingEvent[] = [
    {
      kind: 'page-opened',
      offsetMs: 0,
      pageId: 'page1',
      openerPageId: null,
      cause: 'user',
      url: 'about:blank',
    },
    { kind: 'goto', offsetMs: 0, pageId: 'page1', url },
  ];
  return recordingOf([...lead, ...steps], { schemaVersion: 4 });
}
