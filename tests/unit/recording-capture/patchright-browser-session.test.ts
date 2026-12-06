import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext, CDPSession, Page } from 'patchright';
import { describe, expect, it, vi } from 'vitest';
import type { SessionSignal } from '../../../src/recording-capture/application/ports/browser-launcher.ts';

vi.mock('../../../src/recording-capture/adapters/page-wiring.ts', () => ({
  wirePage: () => Promise.resolve({ settled: () => Promise.resolve() }),
}));

const { startPatchrightSession } =
  await import('../../../src/recording-capture/adapters/patchright-browser-session.ts');
const { trackNavigation } =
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
    close: () => Promise.resolve(),
  });
  return { context: context as unknown as BrowserContext, events };
}

async function startSession(firstPage: Page) {
  const dir = mkdtempSync(join(tmpdir(), 'br-session-'));
  const scriptPath = join(dir, 'capture-script.js');
  writeFileSync(scriptPath, '');
  const { context, events } = fakeContext(firstPage);
  const session = await startPatchrightSession({
    context,
    clock: { now: () => 0 },
    inPageScriptPath: scriptPath,
    startUrl: null,
  });
  const signals: SessionSignal[] = [];
  session.onSignal((signal) => signals.push(signal));
  return { signals, events };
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

function announceNavigation(events: EventEmitter, url: string): void {
  events.emit('Page.frameStartedNavigating', {
    frameId: 'main',
    url,
    navigationType: 'differentDocument',
  });
  events.emit('Page.frameNavigated', { frame: { url } });
}

describe('src/recording-capture/adapters/patchright-browser-session.ts', () => {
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
});
