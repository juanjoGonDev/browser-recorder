import type { RecordingEvent } from '../../shared/domain/recording-event.ts';

const REDACTED = '[redacted]';
// Shorter values would also blank ordinary words in a message.
const MIN_REDACTED_LENGTH = 4;

/** The values a recording types: what must never appear in a log. */
export function collectTypedValues(
  events: readonly RecordingEvent[],
): readonly string[] {
  return events
    .flatMap((event) => {
      if (event.kind === 'fill') return [event.value];
      if (event.kind === 'select-option') return event.values;
      if (event.kind === 'dialog' && event.promptText !== null) {
        return [event.promptText];
      }
      return [];
    })
    .filter((value) => value !== '');
}

/**
 * Defense in depth for free text (messages, warnings, output tails): a typed
 * value that found its way into one is blanked. The longest values go first so
 * a value that contains another is replaced whole.
 */
export function redactValues(text: string, values: readonly string[]): string {
  const secrets = values
    .filter((value) => value.length >= MIN_REDACTED_LENGTH)
    .sort((first, second) => second.length - first.length);
  return secrets.reduce(
    (current, secret) => current.split(secret).join(REDACTED),
    text,
  );
}
