import { normalizeOrigin } from '../../shared/domain/certificate-assignment.ts';
import type { Recording } from '../../shared/domain/recording.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { originOfTemplate } from '../../shared/domain/text-template.ts';

const URL_EVENT_KINDS: ReadonlySet<RecordingEvent['kind']> = new Set([
  'goto',
  'wait-for-url',
  'page-opened',
]);

/** A URL template always goes to the origin it writes out. */
function eventUrl(event: RecordingEvent): string | null {
  if (!URL_EVENT_KINDS.has(event.kind) || !('url' in event)) return null;
  return typeof event.url === 'string'
    ? event.url
    : originOfTemplate(event.url.text);
}

/** The https origins a recording visits, first seen first, without duplicates. */
export function deriveCertificateOrigins(
  recording: Pick<Recording, 'startUrl' | 'events'>,
): readonly string[] {
  const urls = [recording.startUrl, ...recording.events.map(eventUrl)];
  const origins = new Set<string>();
  for (const url of urls) {
    const origin = url === null ? null : normalizeOrigin(url);
    if (origin !== null) origins.add(origin);
  }
  return [...origins];
}
