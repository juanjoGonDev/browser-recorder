/**
 * A recording file that breaks the format. `field` is the path of the value
 * that does, such as `events[4].value.name`, so a caller can point at it
 * without reading the message.
 */
export class RecordingFormatError extends Error {
  readonly field: string;

  constructor(field: string, expected: string) {
    super(`Invalid recording: ${field} must be ${expected}.`);
    this.name = 'RecordingFormatError';
    this.field = field;
  }
}

export function failRecording(field: string, expected: string): never {
  throw new RecordingFormatError(field, expected);
}
