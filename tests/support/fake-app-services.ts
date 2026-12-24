import type { DialogReply } from '../../src/shared/domain/recording-event.ts';
import type { BrowserChoice } from '../../src/shared/domain/browser-choice.ts';
import type { CertificateAssignment } from '../../src/shared/domain/certificate-assignment.ts';
import type { Recording } from '../../src/shared/domain/recording.ts';
import type { ResolvedInputs } from '../../src/shared/domain/recording-inputs.ts';
import type { ReplayTiming } from '../../src/shared/domain/replay-timing.ts';
import type {
  AppServices,
  NewRecordingRequest,
  RecordingSteps,
} from '../../src/tui/application/ports/app-services.ts';
import type {
  BrowserOptionView,
  CertificateView,
  EditableRecording,
  EnvironmentView,
  LibraryEntryView,
  LiveRecordingView,
  LiveReplayView,
  McpView,
  ChangeView,
  PendingImportView,
  RecordingUpdateView,
  ReplayView,
  SavedRecordingView,
} from '../../src/tui/domain/app-views.ts';
import { validateName } from '../../src/script-library/domain/validate-name.ts';
import { validateStartUrl } from '../../src/script-library/domain/validate-start-url.ts';
import {
  BROWSER_VIEWS,
  PENDING_IMPORT,
  certificateView,
  mcpView,
  recordingWith,
  clicks,
} from './tui-fixtures.ts';

export class FakeLiveRecording implements LiveRecordingView {
  warnings: readonly string[] = [];
  readonly responses: {
    action: 'accept' | 'dismiss';
    promptText: string | null;
  }[] = [];
  stopCount = 0;
  /** What `stop()` resolves with; the origins the save stored. */
  savedCertificateRequests: readonly string[] = [];
  /** When set, `stop()` rejects with it. */
  stopError: Error | null = null;
  discardCount = 0;
  restartCount = 0;
  pauseCount = 0;
  resumeCount = 0;
  /** When set, `restart()` rejects with it. */
  restartError: Error | null = null;
  unsubscribeCount = 0;
  private readonly listeners: ((update: RecordingUpdateView) => void)[] = [];

  subscribe(listener: (update: RecordingUpdateView) => void): () => void {
    this.listeners.push(listener);
    return () => {
      this.unsubscribeCount += 1;
    };
  }

  emit(update: RecordingUpdateView): void {
    for (const listener of this.listeners) listener(update);
  }

  respondToDialog(response: {
    readonly action: 'accept' | 'dismiss';
    readonly promptText: string | null;
  }): Promise<void> {
    this.responses.push({ ...response });
    return Promise.resolve();
  }

  stop(): Promise<SavedRecordingView> {
    this.stopCount += 1;
    if (this.stopError !== null) return Promise.reject(this.stopError);
    return Promise.resolve({
      certificateRequests: this.savedCertificateRequests,
    });
  }

  discard(): Promise<void> {
    this.discardCount += 1;
    return Promise.resolve();
  }

  restart(): Promise<void> {
    this.restartCount += 1;
    if (this.restartError !== null) return Promise.reject(this.restartError);
    return Promise.resolve();
  }

  pause(): void {
    this.pauseCount += 1;
  }

  resume(): Promise<void> {
    this.resumeCount += 1;
    return Promise.resolve();
  }
}

export class FakeLiveReplay implements LiveReplayView {
  warnings: readonly string[] = [];
  cancelCount = 0;
  readonly answers: DialogReply[] = [];
  readonly finished: Promise<ReplayView>;
  private readonly listeners: ((view: ReplayView) => void)[] = [];
  private finish: (view: ReplayView) => void = () => undefined;

  constructor() {
    this.finished = new Promise((resolve) => {
      this.finish = resolve;
    });
  }

  subscribe(listener: (view: ReplayView) => void): () => void {
    this.listeners.push(listener);
    return () => undefined;
  }

  emit(view: ReplayView): void {
    for (const listener of this.listeners) listener(view);
  }

  resolveFinished(view: ReplayView): void {
    this.finish(view);
  }

  cancel(): Promise<void> {
    this.cancelCount += 1;
    return Promise.resolve();
  }

  answerDialog(response: DialogReply): void {
    this.answers.push(response);
  }
}

export interface FakeServicesHandle {
  readonly services: AppServices;
  readonly live: FakeLiveRecording;
  readonly replay: FakeLiveReplay;
  readonly startRequests: (NewRecordingRequest & {
    readonly browser: BrowserChoice;
    readonly certificate?: CertificateAssignment | null;
  })[];
  /** Every `assignCertificate` call, in order. */
  readonly assigned: {
    slug: string;
    assignment: CertificateAssignment | null;
  }[];
  readonly removed: string[];
  readonly renamed: { slug: string; name: string }[];
  readonly changedBrowsers: { slug: string; choice: BrowserChoice }[];
  /** Every `saveSteps` call, in order. */
  readonly savedSteps: { opened: EditableRecording; steps: RecordingSteps }[];
  /** The folder of every `openForEdit` call, in order. */
  readonly openedForEdit: string[];
  /** What `library.load` returns. */
  recording: Recording;
  /** Makes `library.load` reject. */
  loadError: Error | null;
  /** Makes `library.saveSteps` reject. */
  saveStepsError: Error | null;
  /** Every recording `library.check` was asked about, in order. */
  readonly checked: Recording[];
  /** What `library.check` answers: a refusal message, or `null`. */
  checkError: string | null;
  readonly replayed: string[];
  /** The timing each replay was started with, in order. */
  readonly replayTimings: ReplayTiming[];
  /** The inputs each replay was started with, in order; `undefined` for none. */
  readonly replayInputs: (ResolvedInputs | undefined)[];
  /** What `replay.today()` answers. */
  today: string;
  /** Everything the certificate services were asked, in order. */
  readonly certificateCalls: {
    readonly inspected: { path: string; password: string }[];
    readonly committed: { token: string; label: string }[];
    readonly discarded: string[];
    readonly renamed: { id: string; label: string }[];
    readonly removed: string[];
  };
  /** The certificates `certificates.list()` returns. */
  certificates: CertificateView[];
  /** What import step 1 returns. */
  pendingImport: PendingImportView;
  /** How many recordings use each certificate id. */
  assignedCounts: Record<string, number>;
  /** The origins `library.suggestedOrigins` derives, by slug. */
  suggestedOrigins: Record<string, readonly string[]>;
  certificatesError: Error | null;
  inspectError: Error | null;
  commitError: Error | null;
  certificateRenameError: Error | null;
  certificateRemoveError: Error | null;
  countError: Error | null;
  entries: LibraryEntryView[];
  browsers: readonly BrowserOptionView[];
  environment: (onLine: (line: string) => void) => Promise<EnvironmentView>;
  renameError: Error | null;
  changeBrowserError: Error | null;
  removeError: Error | null;
  startError: Error | null;
  /** Makes `replay.start` reject, as when the profile cannot be read. */
  replayError: Error | null;
  /** Makes `browsers.list()` reject, as when detection fails. */
  browsersError: Error | null;
  /** While set, `browsers.list()` waits for it: detection in progress. */
  browsersGate: Promise<void> | null;
  /** While set, `library.list()` waits for it: the listing is in progress. */
  listGate: Promise<void> | null;
  listCount: number;
  /** What the MCP screen loads; the fake changes it like the real store. */
  mcp: McpView;
  /** Makes every MCP call reject. */
  mcpError: Error | null;
  mcpLoadCount: number;
  /** What the Changes screen lists. */
  changes: ChangeView[];
  /** Makes the changes list and restore reject. */
  changesError: Error | null;
  /** The `slug/file` of every restore, in order. */
  restored: string[];
}

/** Fake `AppServices` using the real validators, with everything observable. */
export function createFakeServices(): FakeServicesHandle {
  const live = new FakeLiveRecording();
  const replay = new FakeLiveReplay();
  const handle: FakeServicesHandle = {
    live,
    replay,
    startRequests: [],
    assigned: [],
    removed: [],
    renamed: [],
    changedBrowsers: [],
    savedSteps: [],
    replayInputs: [],
    today: '2027-01-15',
    checked: [],
    checkError: null,
    openedForEdit: [],
    recording: recordingWith(clicks(3)),
    loadError: null,
    saveStepsError: null,
    replayed: [],
    replayTimings: [],
    certificateCalls: {
      inspected: [],
      committed: [],
      discarded: [],
      renamed: [],
      removed: [],
    },
    certificates: [],
    pendingImport: PENDING_IMPORT,
    assignedCounts: {},
    suggestedOrigins: {},
    certificatesError: null,
    inspectError: null,
    commitError: null,
    certificateRenameError: null,
    certificateRemoveError: null,
    countError: null,
    entries: [],
    browsers: BROWSER_VIEWS,
    environment: () =>
      Promise.resolve({ kind: 'ready', linuxHint: null, browsers: [] }),
    renameError: null,
    changeBrowserError: null,
    removeError: null,
    startError: null,
    replayError: null,
    browsersError: null,
    browsersGate: null,
    listGate: null,
    listCount: 0,
    mcp: mcpView(),
    mcpError: null,
    mcpLoadCount: 0,
    changes: [],
    changesError: null,
    restored: [],
    services: {
      mcp: mcpServices(() => handle),
      environment: {
        ensureBrowser: (onLine) => handle.environment(onLine),
      },
      library: {
        list: () => {
          handle.listCount += 1;
          // Ungated listings resolve as before, so no other test changes pace.
          if (handle.listGate === null) {
            return Promise.resolve([...handle.entries]);
          }
          return handle.listGate.then(() => [...handle.entries]);
        },
        load: (): Promise<Recording> =>
          handle.loadError === null
            ? Promise.resolve(handle.recording)
            : Promise.reject(handle.loadError),
        openForEdit: (slug) => {
          handle.openedForEdit.push(slug);
          if (handle.loadError !== null)
            return Promise.reject(handle.loadError);
          const { recording } = handle;
          return Promise.resolve({
            folder: slug,
            revision: 'opened',
            recording,
          });
        },
        saveSteps: (opened, steps) => {
          if (handle.saveStepsError !== null) {
            return Promise.reject(handle.saveStepsError);
          }
          handle.savedSteps.push({ opened, steps });
          const recording = {
            ...opened.recording,
            ...steps,
            updatedAt: 'saved',
          };
          return Promise.resolve({ ...opened, revision: 'saved', recording });
        },
        check: (recording) => {
          handle.checked.push(recording);
          return handle.checkError;
        },
        validateName,
        validateStartUrl,
        rename: (slug, name) => {
          if (handle.renameError !== null) {
            return Promise.reject(handle.renameError);
          }
          handle.renamed.push({ slug, name });
          return Promise.resolve();
        },
        changeBrowser: (slug, choice) => {
          if (handle.changeBrowserError !== null) {
            return Promise.reject(handle.changeBrowserError);
          }
          handle.changedBrowsers.push({ slug, choice });
          handle.entries = handle.entries.map((entry) =>
            entry.kind === 'valid' && entry.slug === slug
              ? { ...entry, browser: choice }
              : entry,
          );
          return Promise.resolve();
        },
        remove: (slug) => {
          if (handle.removeError !== null) {
            return Promise.reject(handle.removeError);
          }
          handle.removed.push(slug);
          return Promise.resolve();
        },
        assignCertificate: (slug, assignment) => {
          handle.assigned.push({ slug, assignment });
          return Promise.resolve();
        },
        suggestedOrigins: (slug) =>
          Promise.resolve(handle.suggestedOrigins[slug] ?? []),
      },
      certificates: certificateServices(() => handle),
      browsers: {
        list: async () => {
          await handle.browsersGate;
          if (handle.browsersError !== null) throw handle.browsersError;
          return handle.browsers;
        },
      },
      recording: {
        start: (request) => {
          handle.startRequests.push(request);
          if (handle.startError !== null) {
            return Promise.reject(handle.startError);
          }
          return Promise.resolve(live);
        },
      },
      replay: {
        start: (slug, timing, inputs) => {
          if (handle.replayError !== null) {
            return Promise.reject(handle.replayError);
          }
          handle.replayed.push(slug);
          handle.replayTimings.push(timing);
          handle.replayInputs.push(inputs);
          return Promise.resolve(replay);
        },
        preview: () => Promise.resolve('preview'),
        today: () => handle.today,
      },
    },
  };
  return handle;
}

function certificateServices(
  current: () => FakeServicesHandle,
): AppServices['certificates'] {
  const fail = (error: Error | null): Promise<never> | null =>
    error === null ? null : Promise.reject(error);
  return {
    list: () =>
      fail(current().certificatesError) ??
      Promise.resolve([...current().certificates]),
    inspectImport: (request) => {
      current().certificateCalls.inspected.push({ ...request });
      return (
        fail(current().inspectError) ?? Promise.resolve(current().pendingImport)
      );
    },
    commitImport: (token, label) => {
      const handle = current();
      handle.certificateCalls.committed.push({ token, label });
      const failure = fail(handle.commitError);
      if (failure !== null) return failure;
      const added = certificateView(`id-${label}`, label);
      handle.certificates.push(added);
      return Promise.resolve(added);
    },
    discardImport: (token) => {
      current().certificateCalls.discarded.push(token);
    },
    rename: (id, label) => {
      const handle = current();
      handle.certificateCalls.renamed.push({ id, label });
      const failure = fail(handle.certificateRenameError);
      if (failure !== null) return failure;
      const index = handle.certificates.findIndex((item) => item.id === id);
      const renamed = {
        ...handle.certificates[index],
        label,
      };
      handle.certificates[index] = renamed;
      return Promise.resolve(renamed);
    },
    remove: (id) => {
      const handle = current();
      handle.certificateCalls.removed.push(id);
      const failure = fail(handle.certificateRemoveError);
      if (failure !== null) return failure;
      handle.certificates = handle.certificates.filter(
        (item) => item.id !== id,
      );
      return Promise.resolve();
    },
    countAssigned: (id) =>
      fail(current().countError) ??
      Promise.resolve(current().assignedCounts[id] ?? 0),
    validateLabel: (label) =>
      label.trim() === '' ? 'A label is required.' : null,
  };
}

function mcpServices(current: () => FakeServicesHandle): AppServices['mcp'] {
  const change = (
    key: string,
    update: (client: McpView['clients'][number]) => McpView['clients'][number],
  ): Promise<void> => {
    const handle = current();
    if (handle.mcpError !== null) return Promise.reject(handle.mcpError);
    const clients = handle.mcp.clients.map((client) =>
      client.key === key ? update(client) : client,
    );
    handle.mcp = { ...handle.mcp, clients };
    return Promise.resolve();
  };
  return {
    load: () => {
      const handle = current();
      handle.mcpLoadCount += 1;
      if (handle.mcpError !== null) return Promise.reject(handle.mcpError);
      return Promise.resolve(handle.mcp);
    },
    toggleGrant: (key, permission) =>
      change(key, (client) => ({
        ...client,
        status: 'allowed',
        grants: { ...client.grants, [permission]: !client.grants[permission] },
      })),
    revoke: (key) =>
      change(key, (client) => ({
        ...client,
        status: 'revoked',
        grants: { read: false, replay: false, edit: false },
      })),
    changes: () => {
      const handle = current();
      if (handle.changesError !== null)
        return Promise.reject(handle.changesError);
      return Promise.resolve(handle.changes);
    },
    restore: (slug, file) => {
      const handle = current();
      if (handle.changesError !== null)
        return Promise.reject(handle.changesError);
      handle.restored.push(`${slug}/${file}`);
      return Promise.resolve();
    },
    forget: (key) => {
      const handle = current();
      if (handle.mcpError !== null) return Promise.reject(handle.mcpError);
      const clients = handle.mcp.clients.filter((client) => client.key !== key);
      handle.mcp = { ...handle.mcp, clients };
      return Promise.resolve();
    },
  };
}
