import { BROWSER_REQUIRED_REASON } from '../domain/browser-required.ts';
import type { Intent, MenuTarget } from '../domain/intent.ts';
import { keymap } from '../domain/keymap.ts';
import { MAIN_MENU_ITEMS } from '../domain/main-menu-items.ts';
import type { AppStore } from './app-store.ts';
import {
  messageOf,
  otherBrowsers,
  syncClock,
  type ControllerDeps,
} from './controller-deps.ts';
import type { Handlers } from './intent-handlers.ts';
import { certificateHandlers } from './certificate-intents.ts';
import {
  createCertificatesFlow,
  type CertificatesFlow,
} from './certificates-flow.ts';
import { createEditorFlow, type EditorFlow } from './editor-flow.ts';
import { editorHandlers, type EditorHandlers } from './editor-intents.ts';
import { createLibraryFlow, type LibraryFlow } from './library-flow.ts';
import {
  changesHandlers,
  createChangesFlow,
  type ChangesFlow,
} from './changes-flow.ts';
import { createMcpFlow, mcpHandlers, type McpFlow } from './mcp-flow.ts';
import type { AppServices } from './ports/app-services.ts';
import type { KeyPress } from './ports/terminal.ts';
import type { Timers } from './ports/timers.ts';
import { recordingHandlers } from './recording-intents.ts';
import { replayHandlers } from './replay-intents.ts';
import { createRecordingFlow, type RecordingFlow } from './recording-flow.ts';
import { MANUAL_INSTALL_COMMAND } from '../../shared/domain/patchright-install-commands.ts';
import { createReplayFlow, type ReplayFlow } from './replay-flow.ts';
import { createScreenRouter, type ScreenRouter } from './screen-router.ts';

export interface TuiController {
  /** Checks (and if needed installs) Chromium, then opens the main menu. */
  start(): Promise<void>;
  handleKey(key: KeyPress): Promise<void>;
  /** Called on a timer: reloads the library or MCP list while it is shown. */
  refreshLibrary(): Promise<void>;
}

export interface TuiControllerDeps {
  readonly services: AppServices;
  readonly store: AppStore;
  readonly timers: Timers;
}

export function createTuiController(deps: TuiControllerDeps): TuiController {
  return new IntentController(deps);
}

/** Key names readline gives the markers around a bracketed paste. */
const PASTE_START = 'paste-start';
const PASTE_END = 'paste-end';

class IntentController implements TuiController {
  private isBusy = false;
  private isPasting = false;
  private busyIntent: Intent['kind'] | null = null;
  private readonly deps: ControllerDeps;
  private readonly library: LibraryFlow;
  private readonly recording: RecordingFlow;
  private readonly replay: ReplayFlow;
  private readonly certificates: CertificatesFlow;
  private readonly mcp: McpFlow;
  private readonly changes: ChangesFlow;
  private readonly router: ScreenRouter;
  private readonly handlers: Handlers;

  constructor(deps: ControllerDeps) {
    this.deps = deps;
    this.library = createLibraryFlow(deps);
    this.recording = createRecordingFlow(deps, () => this.library.show());
    this.replay = createReplayFlow(deps);
    this.certificates = createCertificatesFlow(deps);
    const editor = createEditorFlow(deps, this.library);
    this.mcp = createMcpFlow(deps);
    this.changes = createChangesFlow(deps, this.mcp);
    this.router = createScreenRouter(deps.store, {
      library: this.library,
      certificates: this.certificates,
      recording: this.recording,
      replay: this.replay,
      editor,
      mcp: this.mcp,
      changes: this.changes,
    });
    this.handlers = this.buildHandlers(editor);
  }

  async start(): Promise<void> {
    const { store, services } = this.deps;
    syncClock(this.deps);
    let isInstalling = false;
    try {
      const result = await services.environment.ensureBrowser((line) => {
        if (!isInstalling) store.dispatch({ type: 'setup-installing' });
        isInstalling = true;
        store.dispatch({ type: 'setup-output', line });
      });
      store.dispatch(
        result.kind === 'ready'
          ? {
              type: 'setup-ready',
              linuxHint: result.linuxHint,
              browsers: result.browsers,
            }
          : {
              type: 'setup-failed',
              manualCommand: result.manualCommand,
              exitCode: result.exitCode,
              browsers: await otherBrowsers(this.deps),
            },
      );
    } catch (error) {
      store.dispatch({ type: 'setup-output', line: messageOf(error) });
      store.dispatch({
        type: 'setup-failed',
        manualCommand: MANUAL_INSTALL_COMMAND,
        exitCode: null,
        browsers: await otherBrowsers(this.deps),
      });
    }
  }

  /** A submitted prompt answer is final; only a resume drain keeps typing. */
  private keepsBusyEdits(): boolean {
    return (
      this.deps.store.getState().screen.kind === 'recording' &&
      this.busyIntent !== 'respond-dialog'
    );
  }

  async handleKey(key: KeyPress): Promise<void> {
    if (this.tracksPaste(key)) return;
    // Any key closes a drawn notice, even one that means nothing; the key
    // then does its normal job.
    this.library.dismissNotice();
    const intent = this.intentOf(key);
    if (intent === null) return;
    if (this.isBusy && intent.kind === 'edit-text' && this.keepsBusyEdits()) {
      // A prompt keeps its text through a resume drain; a submitted form does
      // not, so its fields stay as submitted.
      void this.run(intent);
      return;
    }
    if (this.isBusy && intent.kind !== 'quit') return this.router.halt(intent);
    try {
      const pending = this.run(intent);
      // Synchronous intents (typing, moving) never block the next key, so a
      // paste that arrives as many key presses in one tick is not dropped.
      if (pending === undefined) return;
      this.isBusy = true;
      this.busyIntent = intent.kind;
      await pending;
    } catch (error) {
      this.router.report(messageOf(error));
    } finally {
      this.isBusy = false;
      this.busyIntent = null;
    }
  }

  /** True for a paste marker, which only opens or closes a paste. */
  private tracksPaste(key: KeyPress): boolean {
    if (key.name !== PASTE_START && key.name !== PASTE_END) return false;
    this.isPasting = key.name === PASTE_START;
    return true;
  }

  /** A paste only types: its newlines and letters never run a command. */
  private intentOf(key: KeyPress): Intent | null {
    const intent = keymap(this.deps.store.getState(), key);
    if (this.isPasting && intent?.kind !== 'edit-text') return null;
    return intent;
  }

  async refreshLibrary(): Promise<void> {
    await Promise.all([this.library.refresh(), this.mcp.refresh()]);
  }

  private run(intent: Intent): Promise<void> | undefined {
    const handler = this.handlers[intent.kind] as (
      current: Intent,
    ) => Promise<void> | void;
    const result = handler(intent);
    return result instanceof Promise ? result : undefined;
  }

  private async shutdown(): Promise<void> {
    try {
      this.certificates.discardPending();
      await this.recording.stop();
      await this.router.stopRuns();
    } finally {
      this.deps.store.dispatch({ type: 'quit' });
    }
  }

  private open(target: MenuTarget): Promise<void> | undefined {
    this.certificates.discardPending();
    if (target === 'library') return this.library.show();
    if (target === 'certificates') return this.certificates.show();
    if (target === 'mcp') return this.mcp.show();
    if (target === 'changes') return this.changes.show();
    const { isBrowserAvailable } = this.deps.store.getState();
    if (target === 'new-recording' && !isBrowserAvailable) {
      this.explainBrowserRequired();
      return undefined;
    }
    this.deps.store.dispatch({ type: 'navigate', target });
    // Detection never blocks typing: Enter is refused until the list arrives.
    if (target === 'new-recording') {
      void this.recording.loadBrowsers();
      void this.recording.loadCertificates();
    }
    return undefined;
  }

  private activate(): Promise<void> | undefined {
    const { screen } = this.deps.store.getState();
    const item =
      screen.kind === 'main-menu'
        ? MAIN_MENU_ITEMS[screen.selected]
        : undefined;
    if (item === undefined) return undefined;
    return item.target === 'quit' ? this.shutdown() : this.open(item.target);
  }

  /** The menu always shows the reason; the library needs an inline error. */
  private explainBrowserRequired(): void {
    const { store } = this.deps;
    if (store.getState().screen.kind === 'library') {
      store.dispatch({
        type: 'library-error',
        message: BROWSER_REQUIRED_REASON,
      });
    }
  }

  private async replaySelected(): Promise<void> {
    if (!this.deps.store.getState().isBrowserAvailable) {
      this.explainBrowserRequired();
      return;
    }
    const entry = this.library.selectedEntry();
    const { screen } = this.deps.store.getState();
    if (entry === null || screen.kind !== 'library') return;
    await this.replay.start(entry.slug, screen.timing);
  }

  private buildHandlers(editor: EditorFlow): Handlers {
    return {
      ...this.screenHandlers(),
      ...this.flowHandlers(),
      ...editorHandlers(editor),
    };
  }

  private screenHandlers(): Pick<
    Handlers,
    | 'quit'
    | 'retry-setup'
    | 'open'
    | 'move-selection'
    | 'page-selection'
    | 'activate'
    | 'switch-field'
    | 'edit-text'
    | 'submit'
    | 'cancel'
  > {
    const { store } = this.deps;
    return {
      quit: () => this.shutdown(),
      'retry-setup': () => {
        store.dispatch({ type: 'setup-installing' });
        return this.start();
      },
      open: (intent) => this.open(intent.target),
      'move-selection': (intent) => {
        store.dispatch({ type: 'move-selection', delta: intent.delta });
      },
      'page-selection': (intent) => {
        store.dispatch({ type: 'page-selection', direction: intent.direction });
      },
      activate: () => this.activate(),
      'switch-field': () => {
        store.dispatch({ type: 'switch-field' });
      },
      'edit-text': (intent) => {
        store.dispatch({ type: 'edit-text', edit: intent.edit });
      },
      submit: () => this.router.submit(),
      cancel: () => this.router.cancel(),
    };
  }

  private flowHandlers(): Omit<
    Handlers,
    keyof ReturnType<IntentController['screenHandlers']> | keyof EditorHandlers
  > {
    const { store } = this.deps;
    return {
      ...certificateHandlers(store, {
        certificates: this.certificates,
        library: this.library,
      }),
      ...recordingHandlers(store, {
        recording: this.recording,
        router: this.router,
      }),
      ...replayHandlers(this.replay, this.router),
      ...mcpHandlers(this.mcp),
      ...changesHandlers(this.changes),
      'cycle-option': (intent) => {
        store.dispatch({ type: 'cycle-option', delta: intent.delta });
      },
      'replay-selected': () => this.replaySelected(),
      'toggle-timing': () => {
        store.dispatch({ type: 'toggle-timing' });
      },
      'show-timeline': () => this.library.showTimeline(),
      'begin-rename': () => {
        store.dispatch({ type: 'begin-rename' });
      },
      'begin-browser-change': () => {
        this.library.beginBrowserChange();
      },
    };
  }
}
