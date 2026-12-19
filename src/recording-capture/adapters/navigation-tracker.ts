import type { CDPSession } from 'patchright';
import type { NavigationType } from '../application/ports/browser-launcher.ts';

export interface NavigationReport {
  readonly url: string;
  readonly navigationType: NavigationType;
  /** Position in the session history right after the navigation committed. */
  readonly entryIndex: number | null;
  /** Stable identity of the committed session-history entry. */
  readonly entryId: number | null;
  /** Stamped when the browser reported the commit. */
  readonly receivedAt: number;
  /** The page asked for this navigation itself: link, form, script, self-reload. */
  readonly isPageInitiated: boolean;
}

const CDP_TYPES: Readonly<Record<string, NavigationType>> = {
  reload: 'reload',
  reloadBypassingCache: 'reload',
  historyDifferentDocument: 'back_forward',
  historySameDocument: 'traverse',
  differentDocument: 'navigate',
  sameDocument: 'push',
};

const WITHIN_DOCUMENT_TYPES: Readonly<Record<string, NavigationType>> = {
  fragment: 'push',
  historyApi: 'push',
};

const NOT_REPORTED = /^(?:about|chrome-error):/;
// Commits can precede activation; retry brief "not active" reads, but never
// let a stalled CDP request hold resume indefinitely.
const HISTORY_READ_ATTEMPTS = 40;
const HISTORY_READ_RETRY_MS = 25;
const HISTORY_READ_TIMEOUT_MS = 1_000;
export const RESUME_DRAIN_TIMEOUT_MS = 1_000;

/** The navigation type CDP announced, in the vocabulary of the signals. */
export function navigationTypeOf(
  cdpType: string | undefined,
  withinDocumentType?: string,
): NavigationType {
  const announced = cdpType === undefined ? undefined : CDP_TYPES[cdpType];
  const within =
    withinDocumentType === undefined
      ? undefined
      : WITHIN_DOCUMENT_TYPES[withinDocumentType];
  return announced ?? within ?? 'unknown';
}

interface Requested {
  readonly frameId: string;
  readonly url: string;
  readonly disposition: string;
}
interface Started {
  readonly frameId: string;
  readonly url: string;
  readonly navigationType?: string;
}
interface Navigated {
  readonly frame: {
    readonly url: string;
    /** Chromium keeps the fragment apart from `url`. */
    readonly urlFragment?: string;
    readonly parentId?: string;
  };
}
interface WithinDocument {
  readonly frameId: string;
  readonly url: string;
  readonly navigationType?: string;
}

interface Deps {
  readonly now: () => number;
  readonly onNavigation: (report: NavigationReport) => void;
  /** Waits between history reads; a real timer unless a test replaces it. */
  readonly sleep?: (ms: number) => Promise<void>;
}

const realSleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

interface HistoryPosition {
  readonly entryIndex: number | null;
  readonly entryId: number | null;
}

const UNKNOWN_HISTORY_POSITION: HistoryPosition = {
  entryIndex: null,
  entryId: null,
};

async function historyPositionOf(
  cdp: CDPSession,
  sleep: (ms: number) => Promise<void>,
  expectedUrl: string,
): Promise<HistoryPosition> {
  const deadline = performance.now() + HISTORY_READ_TIMEOUT_MS;
  for (let attempt = 1; attempt <= HISTORY_READ_ATTEMPTS; attempt += 1) {
    const remainingMs = deadline - performance.now();
    if (remainingMs <= 0) break;
    try {
      const history = await withTimeout(
        cdp.send('Page.getNavigationHistory'),
        remainingMs,
      );
      if (history === null) break;
      const current = history.entries[history.currentIndex];
      if (current === undefined) {
        return { entryIndex: history.currentIndex, entryId: null };
      }
      if (current.url !== expectedUrl) return UNKNOWN_HISTORY_POSITION;
      return {
        entryIndex: history.currentIndex,
        entryId: current.id,
      };
    } catch {
      const retryMs = Math.min(
        HISTORY_READ_RETRY_MS,
        deadline - performance.now(),
      );
      if (attempt < HISTORY_READ_ATTEMPTS && retryMs > 0) await sleep(retryMs);
    }
  }
  return UNKNOWN_HISTORY_POSITION;
}

async function withTimeout<T>(
  work: Promise<T>,
  timeoutMs: number,
): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => {
      resolve(null);
    }, timeoutMs);
  });
  try {
    return await Promise.race([work, timeout]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

interface Announcement {
  readonly cdpType: string | undefined;
  readonly isPageInitiated: boolean;
}

type Reporter = (
  url: string,
  navigationType: NavigationType,
  isPageInitiated: boolean,
) => void;

export interface NavigationReader {
  /** Resolves after every committed navigation announced so far is reported. */
  idle(): Promise<void>;
  /** Navigations announced so far; a drain that saw fewer must look again. */
  reportCount(): number;
}

export async function settlesBeforeDeadline(
  work: Promise<unknown>,
  deadlineMs: number,
): Promise<boolean> {
  const remainingMs = deadlineMs - performance.now();
  if (remainingMs <= 0) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<boolean>((resolve) => {
    timer = setTimeout(() => {
      resolve(false);
    }, remainingMs);
  });
  try {
    return await Promise.race([work.then(() => true), deadline]);
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** Readers and their report counts only grow, so the sum moves on any change. */
function revisionOf(readers: ReadonlySet<NavigationReader>): number {
  let revision = readers.size;
  for (const reader of readers) revision += reader.reportCount();
  return revision;
}

/** Drains one session's readers until none joined or reported meanwhile. */
export async function flushPendingNavigationReports(
  readers: ReadonlySet<NavigationReader>,
  deadlineMs = performance.now() + RESUME_DRAIN_TIMEOUT_MS,
): Promise<boolean> {
  let flushedRevision: number;
  do {
    flushedRevision = revisionOf(readers);
    const didSettle = await settlesBeforeDeadline(
      Promise.all([...readers].map((reader) => reader.idle())),
      deadlineMs,
    );
    if (!didSettle) return false;
  } while (flushedRevision !== revisionOf(readers));
  return true;
}

/** Only a request that stays in the requesting tab can be the next start. */
const CURRENT_TAB = 'currentTab';

/**
 * Pairs the URL the page asked to navigate to with the next main frame start.
 * Every start clears the request, so one that was cancelled, or that belongs
 * to another URL, never labels a navigation the user starts later.
 */
function createPairing(mainFrameId: string) {
  let requestedUrl: string | undefined;
  return {
    request(event: Requested): void {
      const isCurrentTabRequest =
        event.frameId === mainFrameId && event.disposition === CURRENT_TAB;
      if (isCurrentTabRequest) requestedUrl = event.url;
    },
    isPaired(event: Started): boolean {
      if (event.frameId !== mainFrameId) return false;
      const isPaired = requestedUrl === event.url;
      requestedUrl = undefined;
      return isPaired;
    },
  };
}

/**
 * Reads the history index of each committed navigation, one read at a time: a
 * retried read must not let a later navigation be reported before the one
 * that committed first.
 */
function createHistoryReporter(
  cdp: CDPSession,
  deps: Deps,
): { report: Reporter; reader: NavigationReader } {
  const sleep = deps.sleep ?? realSleep;
  let previous: Promise<void> = Promise.resolve();
  let latestSequence = 0;
  const report: Reporter = (url, navigationType, isPageInitiated) => {
    if (NOT_REPORTED.test(url)) return;
    const receivedAt = deps.now();
    const sequence = ++latestSequence;
    const reported = previous.then(async () => {
      const position = await historyPositionOf(cdp, sleep, url);
      const committedPosition =
        sequence === latestSequence ? position : UNKNOWN_HISTORY_POSITION;
      deps.onNavigation({
        url,
        navigationType,
        ...committedPosition,
        receivedAt,
        isPageInitiated,
      });
    });
    previous = reported.catch(() => undefined);
  };
  const reader: NavigationReader = {
    reportCount: () => latestSequence,
    async idle() {
      let pending = previous;
      let hasNewReports = true;
      while (hasNewReports) {
        await pending;
        const latest = previous;
        hasNewReports = latest !== pending;
        pending = latest;
      }
    },
  };
  return { report, reader };
}

/**
 * Classifies main frame navigations from Node, over CDP only: the type comes
 * from `Page.frameStartedNavigating` (reload, history traversal, ordinary
 * navigation) and the history index from `Page.getNavigationHistory` once the
 * navigation committed. Nothing runs in the page.
 */
export async function trackNavigation(
  cdp: CDPSession,
  deps: Deps,
): Promise<NavigationReader> {
  await cdp.send('Page.enable');
  const { frameTree } = await cdp.send('Page.getFrameTree');
  const mainFrameId = frameTree.frame.id;
  let announced: Announcement | undefined;

  const history = createHistoryReporter(cdp, deps);
  const pairing = createPairing(mainFrameId);
  const reportAnnounced = (url: string, withinType?: string): void => {
    const taken = announced;
    announced = undefined;
    history.report(
      url,
      navigationTypeOf(taken?.cdpType, withinType),
      taken?.isPageInitiated ?? false,
    );
  };

  cdp.on('Page.frameRequestedNavigation', (event: Requested) => {
    pairing.request(event);
  });
  cdp.on('Page.frameStartedNavigating', (event: Started) => {
    const isPageInitiated = pairing.isPaired(event);
    if (event.frameId === mainFrameId) {
      announced = { cdpType: event.navigationType, isPageInitiated };
    }
  });
  cdp.on('Page.frameNavigated', (event: Navigated) => {
    const { url, urlFragment, parentId } = event.frame;
    if (parentId === undefined) reportAnnounced(url + (urlFragment ?? ''));
  });
  cdp.on('Page.navigatedWithinDocument', (event: WithinDocument) => {
    if (event.frameId !== mainFrameId) return;
    reportAnnounced(event.url, event.navigationType);
  });
  return history.reader;
}
