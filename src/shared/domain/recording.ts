import type { BrowserChoice } from './browser-choice.ts';
import type { CertificateAssignment } from './certificate-assignment.ts';
import type { RecordingEvent } from './recording-event.ts';
import type { InputDeclaration } from './recording-inputs.ts';

/**
 * The size the page was recorded at. A `window` is a real browser window whose
 * viewport follows the browser chrome; `emulated` pins fixed viewport metrics
 * (what schema version 1 recordings used).
 */
export interface Display {
  readonly kind: 'window' | 'emulated';
  readonly width: number;
  readonly height: number;
}

/** The persisted source of truth for one recorded session. */
export interface Recording {
  /**
   * 3 when a step holds a condition or the recording uses inputs, 4 when it
   * holds a result step, so older releases refuse the file.
   */
  readonly schemaVersion: 2 | 3 | 4;
  readonly name: string;
  readonly slug: string;
  readonly startUrl: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly status: 'recording' | 'complete';
  readonly durationMs: number;
  readonly display: Display;
  readonly browser: BrowserChoice;
  /** Optional so recordings written before certificates stay valid. */
  readonly certificate?: CertificateAssignment;
  /**
   * Https origins that asked for a client certificate while recording and are
   * not covered by `certificate`. Optional and omitted when empty, so
   * recordings without requests stay byte-identical.
   */
  readonly certificateRequests?: readonly string[];
  /** Typed parameters of a replay. Omitted when none, like the requests. */
  readonly inputs?: readonly InputDeclaration[];
  readonly events: readonly RecordingEvent[];
}
