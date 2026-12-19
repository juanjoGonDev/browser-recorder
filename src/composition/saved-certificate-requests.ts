import type { RecordingSink } from '../recording-capture/application/ports/recording-sink.ts';

export interface SavedCertificateRequests {
  /** Hands every save to the wrapped sink and remembers what it stored. */
  readonly sink: RecordingSink;
  /** The origins of the last save attempt; empty when that attempt failed. */
  current(): readonly string[];
}

/**
 * Wraps the innermost sink, so it sees exactly what reaches the library. A
 * failed attempt clears the memory: the file then holds the previous save, and
 * the user must not be told about origins that were not stored.
 */
export function trackSavedCertificateRequests(
  inner: RecordingSink,
): SavedCertificateRequests {
  let stored: readonly string[] = [];
  return {
    current: () => stored,
    sink: {
      save: async (recording) => {
        stored = [];
        await inner.save(recording);
        stored = recording.certificateRequests ?? [];
      },
    },
  };
}
