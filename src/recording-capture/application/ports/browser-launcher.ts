import type { ClientCertificateHandoff } from '../../../shared/domain/client-certificate.ts';
import type { Locator } from '../../../shared/domain/locator.ts';
import type {
  DialogType,
  PageId,
} from '../../../shared/domain/recording-event.ts';
import type { Display } from '../../../shared/domain/recording.ts';
import type { CapturedEvent } from '../../domain/captured-event.ts';

/** What the composition prepared: plain data, nothing the adapter must compute. */
export interface LaunchTarget {
  /** `null` launches the bundled Chromium. */
  readonly executablePath: string | null;
  readonly userDataDir: string;
  readonly browserArgs: readonly string[];
  /** A copy of a real profile needs the browser's real keychain access. */
  readonly shouldUseRealKeychain: boolean;
}

export interface LaunchOptions {
  readonly startUrl: string | null;
  readonly display: Display;
  readonly isHeadless: boolean;
  readonly target: LaunchTarget;
  /** Offered to the listed origins only; absent keeps today's launch options. */
  readonly clientCertificate?: ClientCertificateHandoff;
}

export interface DialogResponse {
  readonly action: 'accept' | 'dismiss';
  readonly promptText: string | null;
}

export type NavigationType =
  | 'navigate'
  | 'reload'
  | 'back_forward'
  | 'push'
  | 'replace'
  | 'traverse'
  | 'unknown';

/** What a page tells the session, stamped at Node receipt. */
export type PageSignal = {
  readonly receivedAt: number;
  readonly pageId: PageId;
} & (
  | {
      readonly kind: 'dom';
      readonly framePath: readonly string[];
      readonly payload: CapturedEvent;
      readonly candidates: readonly Locator[];
    }
  | {
      readonly kind: 'navigation';
      readonly url: string;
      readonly navigationType: NavigationType;
      readonly entryIndex: number | null;
      /** Stable CDP ID; absent or `null` makes native traversal unsafe. */
      readonly entryId?: number | null;
      /** The page asked for this navigation itself: link, form, script, self-reload. */
      readonly isPageInitiated: boolean;
    }
  | {
      readonly kind: 'page-opened';
      readonly openerPageId: PageId | null;
      readonly url: string;
    }
  | { readonly kind: 'page-closed' }
  | { readonly kind: 'browser-closed' }
  | {
      readonly kind: 'dialog-opened';
      readonly dialogType: DialogType;
      readonly message: string;
      readonly defaultValue: string;
      /** The dialog's number on its page, from 1, counted when it opens. */
      readonly ordinal: number;
    }
  /**
   * The browser handled the dialog itself (a headed window shows its own
   * native one), so the recorder's prompt never received the answer.
   */
  | {
      readonly kind: 'dialog-closed';
      readonly dialogType: DialogType;
      readonly message: string;
      readonly defaultValue: string;
      readonly ordinal: number;
      readonly action: DialogResponse['action'];
      readonly promptText: string | null;
    }
);

/**
 * A site asked for a client certificate. It belongs to the whole browser
 * context, not to a page, so it never reaches the timeline.
 */
export interface CertificateRequestSignal {
  readonly kind: 'certificate-requested';
  /** The normalized https origin that asked. */
  readonly origin: string;
}

/** A page of the recorded browser crashed; it never reaches the timeline. */
export interface PageCrashSignal {
  readonly kind: 'page-crashed';
  readonly pageId: PageId;
}

/** What the browser adapter tells the session. */
export type SessionSignal =
  PageSignal | CertificateRequestSignal | PageCrashSignal;

export interface BrowserSession {
  onSignal(listener: (signal: SessionSignal) => void): void;
  respondToDialog(response: DialogResponse): Promise<void>;
  /** Drains signals still in flight, such as pending history reads. */
  flushPendingSignals(): Promise<void>;
  close(): Promise<void>;
}

export interface BrowserLauncher {
  launch(options: LaunchOptions): Promise<BrowserSession>;
}
