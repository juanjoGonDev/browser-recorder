import type { BrowserChoice } from '../../shared/domain/browser-choice.ts';

export interface DeclaredResult {
  readonly name: string;
  readonly kind: 'assert' | 'extract';
  readonly type: string;
}

/** What the library list shows about one valid recording. */
export interface RecordingSummary {
  readonly slug: string;
  readonly name: string;
  readonly startUrl: string | null;
  readonly createdAt: string;
  readonly durationMs: number;
  readonly stepCount: number;
  /** What the recording ran on; replay launches the same browser. */
  readonly browser: BrowserChoice;
  /** The vault id, so callers can count uses and join the vault status. */
  readonly certificateId?: string;
  /** The origins the certificate is offered to; never a secret. */
  readonly certificateOrigins?: readonly string[];
  /** The results a replay returns, never their values; absent when none. */
  readonly results?: readonly DeclaredResult[];
}
