import { readFileSync } from 'node:fs';
import type { BrowserContext, Page } from 'patchright';
import type { BrowserSession } from '../application/ports/browser-launcher.ts';
import type { MonotonicClock } from '../application/ports/monotonic-clock.ts';
import { certificateRequestOrigin } from '../domain/certificate-requests.ts';
import { createDialogRegistry } from './dialog-registry.ts';
import { watchCrash } from './page-crash-watch.ts';
import { createPageIds } from './page-ids.ts';
import type { PageIds } from './page-ids.ts';
import {
  RESUME_DRAIN_TIMEOUT_MS,
  flushPendingNavigationReports,
  settlesBeforeDeadline,
} from './navigation-tracker.ts';
import type { NavigationReader } from './navigation-tracker.ts';
import { wirePage } from './page-wiring.ts';
import type { WiringDeps } from './page-wiring.ts';
import { createSignalHub } from './signal-hub.ts';
import { createSignalQueue } from './signal-queue.ts';
import type { SignalQueue } from './signal-queue.ts';

export interface PatchrightSessionDeps {
  readonly context: BrowserContext;
  readonly clock: MonotonicClock;
  /** The bundled capture script (`dist/in-page/capture-script.js`). */
  readonly inPageScriptPath: string;
  readonly startUrl: string | null;
}

/** A hung renderer must not keep a stop or a restart from closing. */
const CLOSE_DRAIN_TIMEOUT_MS = RESUME_DRAIN_TIMEOUT_MS;

interface Lifecycle {
  readonly queue: SignalQueue;
  readonly queueRevision: () => number;
  readonly ids: PageIds;
  readonly emit: WiringDeps['emit'];
  readonly clock: MonotonicClock;
  readonly context: BrowserContext;
  readonly navigationReaders: Set<NavigationReader>;
}

async function flushPendingSignals(life: Lifecycle): Promise<void> {
  // Queued page wiring can register a reader after the current reader pass.
  const deadlineMs = performance.now() + RESUME_DRAIN_TIMEOUT_MS;
  let revision: number;
  do {
    revision = life.queueRevision();
    const didDrainQueue = await settlesBeforeDeadline(
      life.queue.idle(),
      deadlineMs,
    );
    if (!didDrainQueue) return;
    const didDrainReaders = await flushPendingNavigationReports(
      life.navigationReaders,
      deadlineMs,
    );
    if (!didDrainReaders) return;
  } while (revision !== life.queueRevision());
}

function watchClosing(page: Page, life: Lifecycle, end: () => void): void {
  page.on('close', () => {
    const receivedAt = life.clock.now();
    life.queue.enqueue(() => {
      const pageId = life.ids.idOf(page);
      life.emit({ kind: 'page-closed', pageId, receivedAt });
      if (life.context.pages().every((open) => open.isClosed())) end();
      return Promise.resolve();
    });
  });
}

function watchNewPages(
  life: Lifecycle,
  wiring: WiringDeps,
  end: () => void,
): void {
  life.context.on('page', (page) => {
    const receivedAt = life.clock.now();
    watchClosing(page, life, end);
    watchCrash(page, life);
    life.queue.enqueue(async () => {
      const opener = await page.opener();
      life.emit({
        kind: 'page-opened',
        pageId: life.ids.idOf(page),
        receivedAt,
        openerPageId: opener === null ? null : life.ids.knownIdOf(opener),
        url: page.url(),
      });
      await wirePage(page, wiring);
    });
  });
}

/**
 * A failed request in any page, popup or worker of the context. The origin
 * is reported straight away: it belongs to no page and never reaches the
 * timeline.
 */
function watchCertificateRequests(
  context: BrowserContext,
  emit: WiringDeps['emit'],
): void {
  context.on('requestfailed', (request) => {
    const failure = request.failure();
    if (failure === null) return;
    const origin = certificateRequestOrigin(request.url(), failure.errorText);
    if (origin !== null) emit({ kind: 'certificate-requested', origin });
  });
}

function createParts(deps: PatchrightSessionDeps) {
  const hub = createSignalHub();
  const state = { isClosing: false, isEnded: false };
  const queue = createSignalQueue();
  let queueRevision = 0;
  const emit: WiringDeps['emit'] = (signal) => {
    if (!state.isClosing) hub.emit(signal);
  };
  const life: Lifecycle = {
    queue: {
      enqueue(task) {
        queueRevision += 1;
        queue.enqueue(task);
      },
      idle: () => queue.idle(),
    },
    queueRevision: () => queueRevision,
    ids: createPageIds(),
    emit,
    clock: deps.clock,
    context: deps.context,
    navigationReaders: new Set(),
  };
  const dialogs = createDialogRegistry();
  const wiring: WiringDeps = {
    ...life,
    dialogs,
    scriptSource: readFileSync(deps.inPageScriptPath, 'utf8'),
  };
  const end = (): void => {
    if (state.isEnded) return;
    state.isEnded = true;
    emit({
      kind: 'browser-closed',
      pageId: 'page1',
      receivedAt: deps.clock.now(),
    });
  };
  return { hub, state, life, dialogs, wiring, end };
}

/**
 * Takes over the first page of a recorded browser and returns the session that
 * reports what happens in it. A headed browser also shows its own native
 * dialog next to the recorder's prompt (see the headed dialog test): a dialog
 * can be answered from either place and both answers are recorded.
 */
export async function startPatchrightSession(
  deps: PatchrightSessionDeps,
): Promise<BrowserSession> {
  const { hub, state, life, dialogs, wiring, end } = createParts(deps);
  // Before the first navigation, so a start page that needs a certificate
  // is not missed.
  watchCertificateRequests(deps.context, life.emit);
  // A persistent context opens its first page itself; a second one would
  // leave a stray blank tab in the user's window.
  const first = deps.context.pages()[0] ?? (await deps.context.newPage());
  watchClosing(first, life, end);
  watchCrash(first, life);
  const wired = await wirePage(first, wiring);
  watchNewPages(life, wiring, end);
  deps.context.on('close', () => {
    life.queue.enqueue(() => {
      end();
      return Promise.resolve();
    });
  });
  // An unreachable start page still leaves a browser the user can work in.
  if (deps.startUrl !== null)
    await first.goto(deps.startUrl).catch(() => undefined);
  // The page is captured from the moment the recorder is shown, not a few
  // milliseconds later.
  await wired.settled();
  return {
    flushPendingSignals: () => flushPendingSignals(life),
    onSignal: (listener) => {
      hub.onSignal(listener);
    },
    respondToDialog: (response) => dialogs.respond(response),
    async close() {
      if (state.isClosing) return;
      state.isClosing = true;
      // Signals are already dropped; the wait only lets wiring finish cleanly.
      await settlesBeforeDeadline(
        life.queue.idle(),
        performance.now() + CLOSE_DRAIN_TIMEOUT_MS,
      );
      await deps.context.close();
    },
  };
}
