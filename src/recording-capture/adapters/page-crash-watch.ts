import type { Page } from 'patchright';
import type { SessionSignal } from '../application/ports/browser-launcher.ts';
import type { PageIds } from './page-ids.ts';
import type { SignalQueue } from './signal-queue.ts';

interface CrashDeps {
  readonly queue: SignalQueue;
  readonly ids: PageIds;
  readonly emit: (signal: SessionSignal) => void;
}

/**
 * Reports a crashed page through the queue so the signal never overtakes the
 * page's own `page-opened`, which is what gives the page its id.
 */
export function watchCrash(page: Page, deps: CrashDeps): void {
  page.on('crash', () => {
    deps.queue.enqueue(() => {
      deps.emit({ kind: 'page-crashed', pageId: deps.ids.idOf(page) });
      return Promise.resolve();
    });
  });
}
