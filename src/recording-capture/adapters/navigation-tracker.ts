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
// The renderer reports a commit before the browser makes the new document the
// active one; until then the history read fails with "Not attached to an
// active page". A slow machine widens that gap, so the read is retried.
const HISTORY_READ_ATTEMPTS = 40;
const HISTORY_READ_RETRY_MS = 25;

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
  readonly frame: { readonly url: string; readonly parentId?: string };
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
  for (let attempt = 1; attempt <= HISTORY_READ_ATTEMPTS; attempt += 1) {
    try {
      const history = await cdp.send('Page.getNavigationHistory');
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
      if (attempt < HISTORY_READ_ATTEMPTS) await sleep(HISTORY_READ_RETRY_MS);
    }
  }
  return UNKNOWN_HISTORY_POSITION;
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
}

const pendingReaders = new Set<WeakRef<NavigationReader>>();
let readerVersion = 0;

export async function flushPendingNavigationReports(): Promise<void> {
  let flushedVersion = -1;
  while (flushedVersion !== readerVersion) {
    flushedVersion = readerVersion;
    const readers: NavigationReader[] = [];
    for (const reference of pendingReaders) {
      const reader = reference.deref();
      if (reader === undefined) pendingReaders.delete(reference);
      else readers.push(reader);
    }
    await Promise.all(readers.map((reader) => reader.idle()));
  }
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
    if (event.frame.parentId === undefined) reportAnnounced(event.frame.url);
  });
  cdp.on('Page.navigatedWithinDocument', (event: WithinDocument) => {
    if (event.frameId !== mainFrameId) return;
    reportAnnounced(event.url, event.navigationType);
  });
  readerVersion += 1;
  pendingReaders.add(new WeakRef(history.reader));
  return history.reader;
}
