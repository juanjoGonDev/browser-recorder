import { EventEmitter } from 'node:events';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserContext, Page } from 'patchright';
import { describe, expect, it, vi } from 'vitest';
import type { SessionSignal } from '../../../src/recording-capture/application/ports/browser-launcher.ts';

vi.mock('../../../src/recording-capture/adapters/page-wiring.ts', () => ({
  wirePage: () => Promise.resolve({ settled: () => Promise.resolve() }),
}));

const { startPatchrightSession } =
  await import('../../../src/recording-capture/adapters/patchright-browser-session.ts');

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
