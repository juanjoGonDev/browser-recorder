import { EventEmitter } from 'node:events';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { BrowserContext, CDPSession, Page } from 'patchright';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SessionSignal } from '../../../src/recording-capture/application/ports/browser-launcher.ts';
import type { WiringDeps } from '../../../src/recording-capture/adapters/page-wiring.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const wirePageControl = vi.hoisted(() => ({
  hook: null as null | ((page: unknown, deps: unknown) => Promise<void>),
  lastDeps: null as WiringDeps | null,
}));

vi.mock('../../../src/recording-capture/adapters/page-wiring.ts', () => ({
  wirePage: async (page: unknown, deps: unknown) => {
    wirePageControl.lastDeps = deps as WiringDeps;
    await wirePageControl.hook?.(page, deps);
    return {
      settled: () => Promise.resolve(),
    };
  },
}));

const { startPatchrightSession } =
  await import('../../../src/recording-capture/adapters/patchright-browser-session.ts');
const { flushPendingNavigationReports, trackNavigation } =
  await import('../../../src/recording-capture/adapters/navigation-tracker.ts');

interface FakePage {
  readonly page: Page;
  readonly crash: () => void;
}

function fakePage(): FakePage {
  const events = new EventEmitter();
  const page = Object.assign(events, {
    opener: () => Promise.resolve(null),
    url: () => 'about:blank',
    isClosed: () => false,
  });
  return { page: page as unknown as Page, crash: () => events.emit('crash') };
}

function fakeContext(firstPage: Page) {
  const events = new EventEmitter();
  const context = Object.assign(events, {
    pages: () => [firstPage],
    newPage: () => Promise.resolve(firstPage),
    close: vi.fn(() => Promise.resolve()),
  });
  return {
    context: context as unknown as BrowserContext,
    events,
    close: context.close,
  };
}

async function startSession(firstPage: Page) {
  const dir = createScratchDir('br-session-');
  const scriptPath = join(dir, 'capture-script.js');
  writeFileSync(scriptPath, '');
  const { context, events, close } = fakeContext(firstPage);
  const session = await startPatchrightSession({
    context,
    clock: { now: () => 0 },
    inPageScriptPath: scriptPath,
    startUrl: null,
  });
  const wiring = wirePageControl.lastDeps;
  if (wiring === null) throw new Error('the first page was not wired');
  const signals: SessionSignal[] = [];
  session.onSignal((signal) => signals.push(signal));
  return { signals, events, session, wiring, closeContext: close };
}

const tick = () => new Promise((resolve) => setImmediate(resolve));

interface HistoryEntry {
  readonly id: number;
  readonly url: string;
}

interface HistorySnapshot {
  readonly currentIndex: number;
  readonly entries: readonly HistoryEntry[];
}

function delayedHistoryCdp() {
  const events = new EventEmitter();
  let historyReadCount = 0;
  let resolveFirst: (history: HistorySnapshot) => void = () => undefined;
  const send = (method: string): Promise<unknown> => {
    if (method === 'Page.enable') return Promise.resolve({});
    if (method === 'Page.getFrameTree') {
      return Promise.resolve({ frameTree: { frame: { id: 'main' } } });
    }
    historyReadCount += 1;
    if (historyReadCount === 1) {
      return new Promise<HistorySnapshot>((resolve) => {
        resolveFirst = resolve;
      });
    }
    return Promise.resolve({
      currentIndex: 1,
      entries: [
        { id: 1, url: 'https://a.test/first' },
        { id: 2, url: 'https://a.test/second' },
      ],
    });
  };
  return {
    cdp: Object.assign(events, { send }) as unknown as CDPSession,
    events,
    historyReadCount: () => historyReadCount,
    resolveFirst: (history: HistorySnapshot) => {
      resolveFirst(history);
    },
  };
}

function announceNavigation(
  events: EventEmitter,
  url: string,
  urlFragment?: string,
): void {
  events.emit('Page.frameStartedNavigating', {
    frameId: 'main',
    url,
    navigationType: 'differentDocument',
  });
  events.emit('Page.frameNavigated', { frame: { url, urlFragment } });
}

async function startPendingHistory(url: string, wiring: WiringDeps) {
  const history = delayedHistoryCdp();
  const reader = await trackNavigation(history.cdp, {
    now: () => 0,
    onNavigation: () => undefined,
    sleep: () => Promise.resolve(),
  });
  wiring.navigationReaders.add(reader);
  announceNavigation(history.events, url);
  await tick();
  return history;
}

function resolveHistory(
  history: ReturnType<typeof delayedHistoryCdp>,
  url: string,
  id: number,
): void {
  history.resolveFirst({
    currentIndex: 0,
    entries: [{ id, url }],
  });
}

function deferred(): {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
} {
  let resolve: () => void = () => undefined;
  const promise = new Promise<void>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function gatePopupNavigation(firstPage: Page, popup: Page, now: () => number) {
  const history = delayedHistoryCdp();
  const wiringStarted = deferred();
  const wiringGate = deferred();
  wirePageControl.hook = async (page, deps) => {
    if (page === firstPage) return;
    wiringStarted.resolve();
    await wiringGate.promise;
    const wiring = deps as WiringDeps;
    const pageId = wiring.ids.idOf(popup);
    const reader = await trackNavigation(history.cdp, {
      now,
      onNavigation: (report) => {
        wiring.emit({ kind: 'navigation', pageId, ...report });
      },
    });
    wiring.navigationReaders.add(reader);
    announceNavigation(history.events, 'https://a.test/popup');
  };
  return {
    history,
    wiringStarted: wiringStarted.promise,
    releaseWiring: () => {
      wiringGate.resolve();
    },
  };
}

describe('src/recording-capture/adapters/patchright-browser-session.ts', () => {
  afterEach(() => {
    wirePageControl.hook = null;
    wirePageControl.lastDeps = null;
    vi.useRealTimers();
  });

  it('reports a crash of the first page', async () => {
    const first = fakePage();
    const { signals } = await startSession(first.page);
    first.crash();
    await tick();
    expect(signals).toContainEqual({ kind: 'page-crashed', pageId: 'page1' });
  });

  it('reports a crash of a page opened later', async () => {
    const first = fakePage();
    const { signals, events } = await startSession(first.page);
    const later = fakePage();
    events.emit('page', later.page);
    await tick();
    later.crash();
    await tick();
    const opened = signals.find((signal) => signal.kind === 'page-opened');
    const crashes = signals.filter((signal) => signal.kind === 'page-crashed');
    expect(crashes).toEqual([
      { kind: 'page-crashed', pageId: opened?.pageId ?? 'missing' },
    ]);
  });

  it('waits for pending navigation reports before flushing session signals', async () => {
    const first = fakePage();
    const { session, wiring } = await startSession(first.page);
    const firstHistory = await startPendingHistory(
      'https://a.test/first',
      wiring,
    );
    expect(firstHistory.historyReadCount()).toBe(1);
    let didFinish = false;
    const flushing = session.flushPendingSignals().then(() => {
      didFinish = true;
    });
    await tick();

    expect(didFinish).toBe(false);
    const secondHistory = await startPendingHistory(
      'https://a.test/second',
      wiring,
    );
    resolveHistory(firstHistory, 'https://a.test/first', 1);
    await tick();
    expect(didFinish).toBe(false);
    resolveHistory(secondHistory, 'https://a.test/second', 2);
    await flushing;

    expect(didFinish).toBe(true);
  });

  it('does not wait for a pending reader of another session', async () => {
    const other = await startSession(fakePage().page);
    const otherHistory = await startPendingHistory(
      'https://a.test/other',
      other.wiring,
    );
    const { session } = await startSession(fakePage().page);
    await tick();
    let didFinish = false;
    const flushing = session.flushPendingSignals().then(() => {
      didFinish = true;
    });
    await tick();
    await tick();
    const didFinishBeforeOtherRead = didFinish;
    resolveHistory(otherHistory, 'https://a.test/other', 1);
    await flushing;

    expect(otherHistory.historyReadCount()).toBe(1);
    expect(didFinishBeforeOtherRead).toBe(true);
  });

  it('waits for readers registered while queued popup wiring drains', async () => {
    const first = fakePage();
    const { signals, events, session, wiring } = await startSession(first.page);
    const firstHistory = await startPendingHistory(
      'https://a.test/first',
      wiring,
    );
    const popup = fakePage();
    const popupHistory = delayedHistoryCdp();
    let releasePopupWiring: () => void = () => undefined;
    let signalPopupWiringStarted: () => void = () => undefined;
    const popupWiringStarted = new Promise<void>((resolve) => {
      signalPopupWiringStarted = resolve;
    });
    const popupWiringGate = new Promise<void>((resolve) => {
      releasePopupWiring = resolve;
    });
    wirePageControl.hook = async (page, deps) => {
      if (page === first.page) return;
      signalPopupWiringStarted();
      await popupWiringGate;
      const popupWiring = deps as WiringDeps;
      const pageId = popupWiring.ids.idOf(page as Page);
      const reader = await trackNavigation(popupHistory.cdp, {
        now: () => 0,
        onNavigation: (report) => {
          popupWiring.emit({ kind: 'navigation', pageId, ...report });
        },
      });
      popupWiring.navigationReaders.add(reader);
      announceNavigation(popupHistory.events, 'https://a.test/popup');
    };
    let didFinish = false;
    const flushing = session.flushPendingSignals().then(() => {
      didFinish = true;
    });
    await tick();

    events.emit('page', popup.page);
    await popupWiringStarted;
    resolveHistory(firstHistory, 'https://a.test/first', 1);
    await tick();
    releasePopupWiring();
    await vi.waitFor(() => {
      expect(popupHistory.historyReadCount()).toBe(1);
    });
    await tick();

    expect(didFinish).toBe(false);
    popupHistory.resolveFirst({
      currentIndex: 0,
      entries: [{ id: 2, url: 'https://a.test/popup' }],
    });
    await flushing;
    wirePageControl.hook = null;

    expect(didFinish).toBe(true);
    expect(signals).toContainEqual(
      expect.objectContaining({
        kind: 'navigation',
        url: 'https://a.test/popup',
        entryId: 2,
      }),
    );
  });

  it('closes the context once queued wiring outlives the close deadline', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'],
    });
    const first = fakePage();
    const { events, session, closeContext } = await startSession(first.page);
    const popup = fakePage();
    const wiringStarted = deferred();
    wirePageControl.hook = async (page) => {
      if (page === first.page) return;
      wiringStarted.resolve();
      // A hung renderer never answers the capture attach.
      await new Promise(() => undefined);
    };
    events.emit('page', popup.page);
    await wiringStarted.promise;

    const closing = session.close();
    await vi.advanceTimersByTimeAsync(999);
    const didCloseBeforeDeadline = closeContext.mock.calls.length > 0;
    await vi.advanceTimersByTimeAsync(1);
    await closing;

    expect(didCloseBeforeDeadline).toBe(false);
    expect(closeContext).toHaveBeenCalledOnce();
  });

  it('uses one absolute deadline for queued wiring and navigation readers', async () => {
    vi.useFakeTimers({
      toFake: ['setTimeout', 'clearTimeout', 'Date', 'performance'],
    });
    const first = fakePage();
    const { signals, events, session } = await startSession(first.page);
    const popup = fakePage();
    let now = 0;
    const popupDrain = gatePopupNavigation(first.page, popup.page, () => now);
    let didFinish = false;
    const flushing = session.flushPendingSignals().then(() => {
      didFinish = true;
    });
    events.emit('page', popup.page);
    await popupDrain.wiringStarted;
    await vi.advanceTimersByTimeAsync(600);
    now = 600;
    popupDrain.releaseWiring();
    await tick();
    expect(popupDrain.history.historyReadCount()).toBe(1);
    await vi.advanceTimersByTimeAsync(200);
    now = 800;
    announceNavigation(popupDrain.history.events, 'https://a.test/second');
    await tick();
    await vi.advanceTimersByTimeAsync(199);
    expect(didFinish).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const didFinishAtDeadline = didFinish;

    now = 1100;
    resolveHistory(popupDrain.history, 'https://a.test/popup', 2);
    await flushing;
    await tick();

    expect(didFinishAtDeadline).toBe(true);
    expect(signals).toContainEqual(
      expect.objectContaining({
        kind: 'navigation',
        url: 'https://a.test/popup',
        receivedAt: 600,
      }),
    );
    expect(signals).toContainEqual(
      expect.objectContaining({
        kind: 'navigation',
        url: 'https://a.test/second',
        receivedAt: 800,
      }),
    );
  });
});

describe('src/recording-capture/adapters/navigation-tracker.ts', () => {
  it('leaves the position unknown when the current history URL is a later commit', async () => {
    const fake = delayedHistoryCdp();
    const reports: {
      url: string;
      entryIndex: number | null;
      entryId: number | null;
    }[] = [];
    await trackNavigation(fake.cdp, {
      now: () => 0,
      onNavigation: ({ url, entryIndex, entryId }) =>
        reports.push({ url, entryIndex, entryId }),
      sleep: () => Promise.resolve(),
    });

    announceNavigation(fake.events, 'https://a.test/first');
    await tick();
    fake.resolveFirst({
      currentIndex: 1,
      entries: [
        { id: 1, url: 'https://a.test/first' },
        { id: 2, url: 'https://a.test/later' },
      ],
    });
    await tick();
    await tick();

    expect(reports).toEqual([
      { url: 'https://a.test/first', entryIndex: null, entryId: null },
    ]);
  });

  it('matches the history entry of a commit whose fragment CDP reports apart', async () => {
    const fake = delayedHistoryCdp();
    const reports: { url: string; entryId: number | null }[] = [];
    await trackNavigation(fake.cdp, {
      now: () => 0,
      onNavigation: ({ url, entryId }) => reports.push({ url, entryId }),
      sleep: () => Promise.resolve(),
    });

    announceNavigation(fake.events, 'https://a.test/b', '#details');
    await tick();
    fake.resolveFirst({
      currentIndex: 0,
      entries: [{ id: 7, url: 'https://a.test/b#details' }],
    });
    await tick();
    await tick();

    expect(reports).toEqual([{ url: 'https://a.test/b#details', entryId: 7 }]);
  });

  it('does not map an earlier commit to a later history snapshot', async () => {
    const fake = delayedHistoryCdp();
    const reports: {
      url: string;
      entryIndex: number | null;
      entryId: number | null;
    }[] = [];
    await trackNavigation(fake.cdp, {
      now: () => 0,
      onNavigation: ({ url, entryIndex, entryId }) =>
        reports.push({ url, entryIndex, entryId }),
      sleep: () => Promise.resolve(),
    });

    announceNavigation(fake.events, 'https://a.test/first');
    await tick();
    expect(fake.historyReadCount()).toBe(1);
    announceNavigation(fake.events, 'https://a.test/second');
    fake.resolveFirst({
      currentIndex: 1,
      entries: [
        { id: 1, url: 'https://a.test/first' },
        { id: 2, url: 'https://a.test/second' },
      ],
    });
    await tick();
    await tick();

    expect(reports).toEqual([
      { url: 'https://a.test/first', entryIndex: null, entryId: null },
      { url: 'https://a.test/second', entryIndex: 1, entryId: 2 },
    ]);
  });

  it('waits for an in-flight history read before the reporter becomes idle', async () => {
    const fake = delayedHistoryCdp();
    const reports: string[] = [];
    const reporter = await trackNavigation(fake.cdp, {
      now: () => 0,
      onNavigation: ({ url }) => reports.push(url),
      sleep: () => Promise.resolve(),
    });
    announceNavigation(fake.events, 'https://a.test/first');
    await tick();
    let didFinish = false;
    const idle = reporter.idle().then(() => {
      didFinish = true;
    });
    await tick();

    expect(didFinish).toBe(false);
    fake.resolveFirst({
      currentIndex: 0,
      entries: [{ id: 1, url: 'https://a.test/first' }],
    });
    await idle;

    expect(reports).toEqual(['https://a.test/first']);
  });

  it('finishes a hung history read with unknown navigation identity', async () => {
    const fake = delayedHistoryCdp();
    const entryIds: (number | null)[] = [];
    const reader = await trackNavigation(fake.cdp, {
      now: () => 0,
      onNavigation: ({ entryId }) => entryIds.push(entryId),
      sleep: () => Promise.resolve(),
    });
    vi.useFakeTimers();
    try {
      announceNavigation(fake.events, 'https://a.test/hung');
      await Promise.resolve();
      expect(fake.historyReadCount()).toBe(1);
      await vi.advanceTimersByTimeAsync(1_000);
      await reader.idle();
    } finally {
      vi.useRealTimers();
    }

    expect(entryIds).toEqual([null]);
  });

  it('waits for a report that starts while another reader is draining', async () => {
    const first = delayedHistoryCdp();
    const second = delayedHistoryCdp();
    const reportedUrls: string[] = [];
    const readers = await Promise.all(
      [first, second].map((history) =>
        trackNavigation(history.cdp, {
          now: () => 0,
          onNavigation: ({ url }) => reportedUrls.push(url),
        }),
      ),
    );
    announceNavigation(first.events, 'https://a.test/first');
    await tick();
    let didFinish = false;
    const flushing = flushPendingNavigationReports(new Set(readers)).then(
      () => {
        didFinish = true;
      },
    );
    await tick();
    announceNavigation(second.events, 'https://a.test/second');
    await tick();
    resolveHistory(first, 'https://a.test/first', 1);
    await tick();

    expect(didFinish).toBe(false);
    resolveHistory(second, 'https://a.test/second', 2);
    await flushing;
    await Promise.all(readers.map((reader) => reader.idle()));

    expect(reportedUrls).toEqual([
      'https://a.test/first',
      'https://a.test/second',
    ]);
  });
});
