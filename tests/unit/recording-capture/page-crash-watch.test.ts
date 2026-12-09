import { EventEmitter } from 'node:events';
import type { Page } from 'patchright';
import { describe, expect, it } from 'vitest';
import { createPageIds } from '../../../src/recording-capture/adapters/page-ids.ts';
import { watchCrash } from '../../../src/recording-capture/adapters/page-crash-watch.ts';
import { createSignalQueue } from '../../../src/recording-capture/adapters/signal-queue.ts';
import type { SessionSignal } from '../../../src/recording-capture/application/ports/browser-launcher.ts';

function fakePage(): { page: Page; crash: () => void } {
  const events = new EventEmitter();
  return {
    page: events as unknown as Page,
    crash: () => events.emit('crash'),
  };
}

function setup() {
  const signals: SessionSignal[] = [];
  const life = {
    queue: createSignalQueue(),
    ids: createPageIds(),
    emit: (signal: SessionSignal) => signals.push(signal),
  };
  return { signals, life };
}

describe('src/recording-capture/adapters/page-crash-watch.ts', () => {
  it('emits page-crashed with the id of the page that crashed', async () => {
    const { signals, life } = setup();
    const first = fakePage();
    const second = fakePage();
    watchCrash(first.page, life);
    watchCrash(second.page, life);
    life.ids.idOf(first.page);
    life.ids.idOf(second.page);
    second.crash();
    await life.queue.idle();
    expect(signals).toEqual([{ kind: 'page-crashed', pageId: 'page2' }]);
  });

  it('emits the crash only after the signals queued before it', async () => {
    const { signals, life } = setup();
    const only = fakePage();
    watchCrash(only.page, life);
    let finishEarlierSignal: () => void = () => undefined;
    life.queue.enqueue(
      () =>
        new Promise<void>((resolve) => {
          finishEarlierSignal = resolve;
        }),
    );
    only.crash();
    await Promise.resolve();
    const signalsWhileEarlierPending = [...signals];

    finishEarlierSignal();
    await life.queue.idle();

    expect(signalsWhileEarlierPending).toEqual([]);
    expect(signals).toEqual([{ kind: 'page-crashed', pageId: 'page1' }]);
  });

  it('emits one signal per crash of each watched page', async () => {
    const { signals, life } = setup();
    const only = fakePage();
    watchCrash(only.page, life);
    only.crash();
    only.crash();
    await life.queue.idle();
    expect(signals.map((signal) => signal.kind)).toEqual([
      'page-crashed',
      'page-crashed',
    ]);
  });
});
