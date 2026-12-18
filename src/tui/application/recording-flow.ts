import type {
  LiveRecordingView,
  RecordingUpdateView,
} from '../domain/app-views.ts';
import {
  messageOf,
  syncClock,
  type ControllerDeps,
} from './controller-deps.ts';
import type { CertificateAssignment } from '../../shared/domain/certificate-assignment.ts';
import type { BrowserChoice } from '../../shared/domain/browser-choice.ts';
import { chosenBrowser, loadBrowserOptions } from './browser-options.ts';
import type { NewRecordingRequest } from './ports/app-services.ts';
import { resolveAssignment } from '../domain/certificate-picker.ts';
import { certificateRequestNotice } from '../domain/certificate-request-notice.ts';

export interface RecordingFlow {
  /** Detects the browsers for the open form; never rejects. */
  loadBrowsers(): Promise<void>;
  /** Lists the stored certificates for the open form; never rejects. */
  loadCertificates(): Promise<void>;
  /** Validates the form and starts recording. */
  submitForm(): Promise<void>;
  /** Saves and ends the session; a second call while stopping is ignored. */
  stop(): Promise<void>;
  /** `false` keeps recording; `true` deletes the session. */
  answerDiscard(isYes: boolean): Promise<void>;
  respondToDialog(action: 'accept' | 'dismiss'): Promise<void>;
  /** Pauses a running recording or continues a paused one. */
  togglePause(): Promise<void>;
  /** Asks first while paused; after a failed restart it retries at once. */
  requestRestart(): Promise<void>;
  /** `false` keeps the recording; `true` starts over. */
  answerRestart(isYes: boolean): Promise<void>;
  isActive(): boolean;
}

export function createRecordingFlow(
  deps: ControllerDeps,
  showLibrary: () => Promise<void>,
): RecordingFlow {
  return new LiveRecordingFlow(deps, showLibrary);
}

class LiveRecordingFlow implements RecordingFlow {
  private live: LiveRecordingView | null = null;
  private unsubscribe: () => void = () => undefined;
  /** The flow's own stop or discard is running: it will leave by itself. */
  private isEnding = false;

  private readonly deps: ControllerDeps;
  private readonly showLibrary: () => Promise<void>;

  constructor(deps: ControllerDeps, showLibrary: () => Promise<void>) {
    this.deps = deps;
    this.showLibrary = showLibrary;
  }

  isActive(): boolean {
    return this.live !== null;
  }

  async loadBrowsers(): Promise<void> {
    const { store } = this.deps;
    try {
      const browsers = await loadBrowserOptions(this.deps);
      store.dispatch({ type: 'browsers-loaded', browsers });
    } catch (error) {
      store.dispatch({ type: 'browsers-failed', message: messageOf(error) });
    }
  }

  async loadCertificates(): Promise<void> {
    const { store, services } = this.deps;
    try {
      const certificates = await services.certificates.list();
      store.dispatch({ type: 'form-certificates-loaded', certificates });
    } catch {
      // The form stays usable without a certificate; a vault problem is
      // reported where it matters, on the Certificates screen.
    }
  }

  async submitForm(): Promise<void> {
    const { screen } = this.deps.store.getState();
    if (screen.kind !== 'new-recording') return;
    const choice = chosenBrowser(screen);
    if (typeof choice === 'string') {
      this.deps.store.dispatch({ type: 'form-error', message: choice });
      return;
    }
    const name = screen.name.value.trim();
    const url = screen.startUrl.value.trim();
    const { library } = this.deps.services;
    const invalid = library.validateName(name) ?? library.validateStartUrl(url);
    if (invalid !== null) {
      this.deps.store.dispatch({ type: 'form-error', message: invalid });
      return;
    }
    const assignment = resolveAssignment(screen);
    if (assignment.kind === 'error') {
      this.deps.store.dispatch({
        type: 'form-error',
        message: assignment.message,
      });
      return;
    }
    const request = { name, startUrl: url === '' ? null : url };
    await this.begin(
      assignment.assignment === null
        ? request
        : { ...request, certificate: assignment.assignment },
      choice,
    );
  }

  async stop(): Promise<void> {
    const live = this.live;
    if (live === null || this.isEnding) return;
    this.isEnding = true;
    this.deps.store.dispatch({ type: 'recording-stopping' });
    let failure: string | null = null;
    let saved: readonly string[] = [];
    try {
      saved = (await live.stop()).certificateRequests;
    } catch (error) {
      failure = messageOf(error);
    }
    await this.leave(failure, saved);
  }

  async answerDiscard(isYes: boolean): Promise<void> {
    const live = this.live;
    if (!isYes || live === null) {
      this.deps.store.dispatch({ type: 'cancel-discard' });
      return;
    }
    this.isEnding = true;
    let failure: string | null = null;
    try {
      await live.discard();
    } catch (error) {
      failure = messageOf(error);
    }
    await this.leave(failure);
  }

  async respondToDialog(action: 'accept' | 'dismiss'): Promise<void> {
    const { screen } = this.deps.store.getState();
    if (this.live === null || screen.kind !== 'recording') return;
    const isPromptAnswer =
      action === 'accept' && screen.pendingDialog?.dialogType === 'prompt';
    await this.live.respondToDialog({
      action,
      promptText: isPromptAnswer ? screen.promptText.value : null,
    });
  }

  async togglePause(): Promise<void> {
    const { screen } = this.deps.store.getState();
    if (this.live === null || this.isEnding || screen.kind !== 'recording') {
      return;
    }
    syncClock(this.deps);
    if (screen.pausedAtMs === null) this.live.pause();
    else await this.live.resume();
  }

  async requestRestart(): Promise<void> {
    const { screen } = this.deps.store.getState();
    if (this.live === null || screen.kind !== 'recording') return;
    if (screen.restartError !== null) {
      await this.restart();
    } else if (screen.pausedAtMs !== null) {
      this.deps.store.dispatch({ type: 'request-restart' });
    }
  }

  async answerRestart(isYes: boolean): Promise<void> {
    if (isYes) await this.restart();
    else this.deps.store.dispatch({ type: 'cancel-restart' });
  }

  private async restart(): Promise<void> {
    const live = this.live;
    if (live === null || this.isEnding) return;
    const { store } = this.deps;
    syncClock(this.deps);
    store.dispatch({ type: 'recording-restarting' });
    try {
      await live.restart();
    } catch (error) {
      store.dispatch({
        type: 'recording-restart-failed',
        message: messageOf(error),
      });
      return;
    }
    syncClock(this.deps);
    store.dispatch({ type: 'recording-restarted' });
  }

  private async begin(
    request: NewRecordingRequest & {
      readonly certificate?: CertificateAssignment;
    },
    browser: BrowserChoice,
  ): Promise<void> {
    syncClock(this.deps);
    try {
      this.live = await this.deps.services.recording.start({
        ...request,
        browser,
      });
    } catch (error) {
      this.deps.store.dispatch({
        type: 'form-error',
        message: messageOf(error),
      });
      return;
    }
    this.deps.store.dispatch({
      type: 'recording-started',
      name: request.name,
      browser,
      warnings: this.live.warnings,
    });
    this.unsubscribe = this.live.subscribe((update) => {
      this.onUpdate(update);
    });
  }

  private onUpdate(update: RecordingUpdateView): void {
    const { screen } = this.deps.store.getState();
    const isPauseTransition =
      screen.kind === 'recording' &&
      (screen.pausedAtMs !== null) !== update.isPaused;
    if (isPauseTransition) syncClock(this.deps);
    this.deps.store.dispatch({ type: 'recording-updated', update });
    // A closing update that arrives while stop or discard is still running
    // would leave first and lose the failure that call is about to report.
    if (update.isClosed && !this.isEnding) {
      void this.leave(null, update.certificateRequests);
    }
  }

  /**
   * Releases the session and returns to the library, showing any failure, or
   * else the notice for the origins the save stored.
   */
  private async leave(
    failure: string | null,
    savedRequests: readonly string[] = [],
  ): Promise<void> {
    if (this.live === null) return;
    this.unsubscribe();
    this.live = null;
    this.isEnding = false;
    await this.showLibrary();
    if (failure !== null) {
      this.deps.store.dispatch({ type: 'library-error', message: failure });
      return;
    }
    const notice = certificateRequestNotice(savedRequests);
    if (notice !== null) {
      this.deps.store.dispatch({ type: 'library-notice', message: notice });
    }
  }
}
