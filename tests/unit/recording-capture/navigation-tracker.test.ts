import { describe, expect, it, vi } from 'vitest';
import { trackNavigation } from '../../../src/recording-capture/adapters/navigation-tracker.ts';
import type { NavigationReport } from '../../../src/recording-capture/adapters/navigation-tracker.ts';
import { FakeCdp } from '../../support/fake-cdp.ts';

const HISTORY = 'Page.getNavigationHistory';
// What Chromium answers while the committed document is not the active one yet.
const NOT_ACTIVE =
  'Protocol error (Page.getNavigationHistory): Not attached to an active page';

async function track(cdp: FakeCdp): Promise<NavigationReport[]> {
  const reports: NavigationReport[] = [];
  await trackNavigation(cdp.asSession(), {
    now: () => 0,
    sleep: () => Promise.resolve(),
    onNavigation: (report) => reports.push(report),
  });
  return reports;
}

function commit(cdp: FakeCdp, url: string, urlFragment?: string): void {
  cdp.emit('Page.frameNavigated', {
    frame: {
      id: 'main',
      url,
      ...(urlFragment === undefined ? {} : { urlFragment }),
    },
  });
}

interface Rig {
  readonly cdp: FakeCdp;
  readonly reports: NavigationReport[];
}

async function rigUp(): Promise<Rig> {
  const cdp = new FakeCdp();
  return { cdp, reports: await track(cdp) };
}

function request(
  cdp: FakeCdp,
  url: string,
  options: { disposition?: string; frameId?: string } = {},
): void {
  cdp.emit('Page.frameRequestedNavigation', {
    frameId: options.frameId ?? 'main',
    reason: 'formSubmissionPost',
    url,
    disposition: options.disposition ?? 'currentTab',
  });
}

function start(cdp: FakeCdp, url: string, frameId = 'main'): void {
  cdp.emit('Page.frameStartedNavigating', {
    frameId,
    url,
    loaderId: 'loader',
    navigationType: 'differentDocument',
  });
}

/** One started navigation that commits, and the flag the tracker reported. */
async function flagAfter(
  rig: Rig,
  started: string,
  committed?: string,
): Promise<boolean | undefined> {
  const before = rig.reports.length;
  start(rig.cdp, started);
  commit(rig.cdp, committed ?? started);
  await vi.waitFor(() => {
    expect(rig.reports).toHaveLength(before + 1);
  });
  return rig.reports.at(-1)?.isPageInitiated;
}

/** Answers each history read with the next outcome, the last one forever. */
function answerHistory(cdp: FakeCdp, outcomes: readonly (number | Error)[]) {
  let call = 0;
  cdp.handlers.set(HISTORY, () => {
    const outcome = outcomes[Math.min(call, outcomes.length - 1)];
    call += 1;
    if (outcome instanceof Error) throw outcome;
    return { currentIndex: outcome, entries: [] };
  });
}

describe('src/recording-capture/adapters/navigation-tracker.ts', () => {
  describe('page-initiated pairing', () => {
    it.each(['http://site.test/saml', 'http://other.test/idp'])(
      'flags a start that follows a current-tab request for %s',
      async (url) => {
        const rig = await rigUp();
        const { cdp } = rig;

        request(cdp, url);

        expect(await flagAfter(rig, url)).toBe(true);
      },
    );

    it('keeps the flag when a redirect commits another URL than the requested one', async () => {
      const rig = await rigUp();
      const { cdp } = rig;

      request(cdp, 'http://site.test/start');

      const isFlagged = await flagAfter(
        rig,
        'http://site.test/start',
        'http://site.test/landed',
      );
      expect(isFlagged).toBe(true);
      expect(rig.reports[0]?.url).toBe('http://site.test/landed');
    });

    it('does not flag a start nobody requested', async () => {
      const rig = await rigUp();

      expect(await flagAfter(rig, 'http://site.test/typed')).toBe(false);
    });

    it.each(['newTab', 'newWindow', 'download'])(
      'ignores a %s request',
      async (disposition) => {
        const rig = await rigUp();
        const { cdp } = rig;

        request(cdp, 'http://site.test/popup', { disposition });

        expect(await flagAfter(rig, 'http://site.test/popup')).toBe(false);
      },
    );

    it('ignores requests and starts of a child frame', async () => {
      const rig = await rigUp();
      const { cdp } = rig;

      request(cdp, 'http://site.test/inner', { frameId: 'child' });
      expect(await flagAfter(rig, 'http://site.test/inner')).toBe(false);

      request(cdp, 'http://site.test/outer');
      start(cdp, 'http://site.test/outer', 'child');
      expect(await flagAfter(rig, 'http://site.test/outer')).toBe(true);
    });

    it('does not pair a request with a start for another URL, and clears it', async () => {
      const rig = await rigUp();
      const { cdp } = rig;

      request(cdp, 'http://site.test/requested');
      expect(await flagAfter(rig, 'http://site.test/other')).toBe(false);
      expect(await flagAfter(rig, 'http://site.test/requested')).toBe(false);
    });

    it('does not carry a cancelled request over to a later start for its URL', async () => {
      const rig = await rigUp();
      const { cdp } = rig;

      request(cdp, 'http://site.test/cancelled');
      expect(await flagAfter(rig, 'http://site.test/typed')).toBe(false);
      expect(await flagAfter(rig, 'http://site.test/cancelled')).toBe(false);
    });

    it('pairs one request with exactly one start', async () => {
      const rig = await rigUp();
      const { cdp } = rig;

      request(cdp, 'http://site.test/once');

      expect(await flagAfter(rig, 'http://site.test/once')).toBe(true);
      expect(await flagAfter(rig, 'http://site.test/once')).toBe(false);
    });
  });

  describe('history index', () => {
    it('reads the index again when the committed page is not active yet', async () => {
      const cdp = new FakeCdp();
      answerHistory(cdp, [new Error(NOT_ACTIVE), 3]);
      const reports = await track(cdp);

      commit(cdp, 'http://site.test/a');

      await vi.waitFor(() => {
        expect(reports).toHaveLength(1);
      });
      expect(reports[0]?.entryIndex).toBe(3);
    });

    it('keeps retrying through several inactive answers', async () => {
      const cdp = new FakeCdp();
      const notActive = new Error(NOT_ACTIVE);
      answerHistory(cdp, [notActive, notActive, notActive, 5]);
      const reports = await track(cdp);

      commit(cdp, 'http://site.test/b');

      await vi.waitFor(() => {
        expect(reports).toHaveLength(1);
      });
      expect(reports[0]?.entryIndex).toBe(5);
      expect(cdp.callsTo(HISTORY)).toHaveLength(4);
    });

    it('reports an unknown index after a bounded number of failed reads', async () => {
      const cdp = new FakeCdp();
      answerHistory(cdp, [new Error(NOT_ACTIVE)]);
      const reports = await track(cdp);

      commit(cdp, 'http://site.test/c');

      await vi.waitFor(() => {
        expect(reports).toHaveLength(1);
      });
      expect(reports[0]?.entryIndex).toBeNull();
      expect(cdp.callsTo(HISTORY).length).toBeGreaterThan(1);
      expect(cdp.callsTo(HISTORY).length).toBeLessThan(100);
    });

    it('reports navigations in commit order even when an earlier read is retried', async () => {
      const cdp = new FakeCdp();
      answerHistory(cdp, [new Error(NOT_ACTIVE), 1, 2]);
      const reports = await track(cdp);

      commit(cdp, 'http://site.test/first');
      commit(cdp, 'http://site.test/second');

      await vi.waitFor(() => {
        expect(reports).toHaveLength(2);
      });
      expect(reports.map(({ url }) => url)).toStrictEqual([
        'http://site.test/first',
        'http://site.test/second',
      ]);
    });
  });

  describe('history entry identity', () => {
    function answerEntries(cdp: FakeCdp, url: string): void {
      cdp.handlers.set(HISTORY, () => ({
        currentIndex: 0,
        entries: [{ id: 7, url }],
      }));
    }

    it('matches the history entry of a commit that carries a URL fragment', async () => {
      const cdp = new FakeCdp();
      answerEntries(cdp, 'http://site.test/b#details');
      const reports = await track(cdp);

      commit(cdp, 'http://site.test/b', '#details');

      await vi.waitFor(() => {
        expect(reports).toHaveLength(1);
      });
      expect(reports[0]).toMatchObject({
        url: 'http://site.test/b#details',
        entryId: 7,
      });
    });

    it('still leaves the identity unknown when the entry is another URL', async () => {
      const cdp = new FakeCdp();
      answerEntries(cdp, 'http://site.test/other#details');
      const reports = await track(cdp);

      commit(cdp, 'http://site.test/b', '#details');

      await vi.waitFor(() => {
        expect(reports).toHaveLength(1);
      });
      expect(reports[0]?.entryId).toBeNull();
    });
  });
});
