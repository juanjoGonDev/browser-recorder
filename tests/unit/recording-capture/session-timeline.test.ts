import { describe, expect, it } from 'vitest';
import type { PageSignal } from '../../../src/recording-capture/application/ports/browser-launcher.ts';
import type { Timeline } from '../../../src/recording-capture/application/session-timeline.ts';
import {
  applyDialogAnswer,
  applySignal,
  createTimeline,
} from '../../../src/recording-capture/application/session-timeline.ts';
import {
  applyGatedSignal,
  pauseTimeline,
  resumeTimeline,
} from '../../../src/recording-capture/application/timeline-pause.ts';
import {
  clickPayload,
  domSignal,
  inputPayload,
  navigationSignal as signalFromSupport,
  pageClosedSignal,
  pageOpenedSignal,
} from '../../support/session-signals.ts';

const T0 = 1000;

type NavigationOptions = Parameters<typeof signalFromSupport>[2] & {
  readonly entryId?: number | null;
};

function navigationSignal(
  receivedAt: number,
  url: string,
  options: NavigationOptions = {},
): PageSignal {
  const { entryId, ...signalOptions } = options;
  return Object.assign(signalFromSupport(receivedAt, url, signalOptions), {
    entryId: entryId ?? null,
  });
}

/** A history entry whose ID equals its index, for tests that need identity. */
function knownEntry(index: number) {
  return { entryIndex: index, entryId: index };
}

function run(signals: readonly PageSignal[]): Timeline {
  return signals.reduce(applySignal, createTimeline(T0));
}

function kinds(timeline: Timeline): string[] {
  return timeline.events.map((event) => event.kind);
}

describe('src/recording-capture/application/session-timeline.ts', () => {
  describe('offsets', () => {
    it('stamps the offset from the receipt time and the session start', () => {
      const timeline = run([domSignal(1500, clickPayload())]);
      expect(timeline.events).toMatchObject([{ kind: 'click', offsetMs: 500 }]);
    });

    it('places an event earlier by the age the page reported', () => {
      const timeline = run([domSignal(2000, clickPayload(300))]);
      expect(timeline.events).toMatchObject([{ offsetMs: 700 }]);
    });

    it('keeps offsets non-decreasing across a backward clock jump', () => {
      const timeline = run([
        domSignal(2000, clickPayload()),
        domSignal(1200, inputPayload('x')),
      ]);
      expect(timeline.events.map((event) => event.offsetMs)).toEqual([
        1000, 1000,
      ]);
    });

    it('leaves out a pause that falls inside the age of a late event', () => {
      // Paused 2050-2100, so the clock origin moved from 1000 to 1050.
      const resumed: Timeline = {
        ...createTimeline(T0 + 50),
        completedPauses: [{ pausedAtMs: 2050, resumedAtMs: 2100 }],
      };
      const timeline = [
        domSignal(2150, clickPayload(150)),
        domSignal(2200, clickPayload(30)),
      ].reduce(applySignal, resumed);
      expect(timeline.events.map((event) => event.offsetMs)).toEqual([
        1000, 1120,
      ]);
    });
  });

  describe('navigation', () => {
    it('records a goto for a navigation no action preceded', () => {
      const timeline = run([navigationSignal(1100, 'https://a.test/')]);
      expect(timeline.events).toMatchObject([
        {
          kind: 'goto',
          url: 'https://a.test/',
          pageId: 'page1',
          offsetMs: 100,
        },
      ]);
    });

    it('records wait-for-url after a click and a goto without one', () => {
      const timeline = run([
        navigationSignal(1100, 'https://a.test/'),
        domSignal(5000, clickPayload()),
        navigationSignal(5400, 'https://a.test/next'),
        navigationSignal(9000, 'https://a.test/later'),
      ]);
      expect(kinds(timeline)).toEqual([
        'goto',
        'click',
        'wait-for-url',
        'goto',
      ]);
    });

    it('keeps goto and the redirect wait-for-url that follows it', () => {
      const timeline = run([
        navigationSignal(3000, 'https://a.test/start'),
        navigationSignal(3300, 'https://a.test/landing'),
      ]);
      expect(kinds(timeline)).toEqual(['goto', 'wait-for-url']);
    });

    it('records reload, back and forward from the entry index', () => {
      const timeline = run([
        navigationSignal(2000, 'https://a.test/a', knownEntry(1)),
        navigationSignal(6000, 'https://a.test/b', knownEntry(2)),
        navigationSignal(9000, 'https://a.test/a', {
          navigationType: 'traverse',
          ...knownEntry(1),
        }),
        navigationSignal(12_000, 'https://a.test/b', {
          navigationType: 'traverse',
          ...knownEntry(2),
        }),
        navigationSignal(15_000, 'https://a.test/b', {
          navigationType: 'reload',
          ...knownEntry(2),
        }),
      ]);
      expect(kinds(timeline)).toEqual([
        'goto',
        'goto',
        'go-back',
        'go-forward',
        'reload',
      ]);
    });

    it('drops a same-URL push that no action caused', () => {
      const timeline = run([
        navigationSignal(2000, 'https://a.test/a'),
        navigationSignal(9000, 'https://a.test/a', { navigationType: 'push' }),
      ]);
      expect(kinds(timeline)).toEqual(['goto']);
    });

    it('counts silent same-URL pushState entries for two Back steps', () => {
      const timeline = run([
        navigationSignal(1100, 'https://a.test/a', {
          entryIndex: 0,
          entryId: 31,
        }),
        navigationSignal(3000, 'https://a.test/a', {
          navigationType: 'push',
          entryIndex: 1,
          entryId: 32,
        }),
        navigationSignal(5000, 'https://a.test/a', {
          navigationType: 'push',
          entryIndex: 2,
          entryId: 33,
        }),
        navigationSignal(7000, 'https://a.test/a', {
          navigationType: 'traverse',
          entryIndex: 1,
          entryId: 32,
        }),
        navigationSignal(9000, 'https://a.test/a', {
          navigationType: 'traverse',
          entryIndex: 0,
          entryId: 31,
        }),
      ]);

      expect(kinds(timeline)).toEqual(['goto', 'go-back', 'go-back']);
    });

    it('does not count a hover or a scroll as the action behind a navigation', () => {
      const timeline = run([
        domSignal(5000, { kind: 'hover', ageMs: 0, description: 'menu' }),
        domSignal(5100, {
          kind: 'scroll',
          ageMs: 0,
          description: '',
          x: 0,
          y: 9,
        }),
        navigationSignal(5300, 'https://a.test/lazy'),
      ]);
      expect(kinds(timeline)).toEqual(['hover', 'scroll', 'goto']);
    });
  });

  describe('page-initiated navigation', () => {
    const pageInitiated = { isPageInitiated: true };

    it('waits for the URL of a navigation the page started 3 s after the last one', () => {
      const timeline = run([
        navigationSignal(2000, 'https://a.test/login'),
        navigationSignal(5000, 'https://a.test/saml', pageInitiated),
      ]);
      expect(timeline.events).toMatchObject([
        { kind: 'goto', url: 'https://a.test/login' },
        { kind: 'wait-for-url', url: 'https://a.test/saml' },
      ]);
    });

    it('keeps the actual URL in history when the wait event strips path parameters', () => {
      const actualUrl = 'https://a.test/account;jsessionid=secret/profile;v=2';
      const timeline = run([
        navigationSignal(1100, 'https://a.test/start'),
        domSignal(2000, clickPayload()),
        navigationSignal(2200, actualUrl, { isPageInitiated: true }),
      ]);

      expect(timeline.events.at(-1)).toMatchObject({
        kind: 'wait-for-url',
        url: 'https://a.test/account/profile',
      });
      expect(
        timeline.navigation.get('page1')?.replayHistory.entries.at(-1)?.url,
      ).toBe(actualUrl);
    });

    it('records a goto for the same signal when the page did not start it', () => {
      const timeline = run([
        navigationSignal(2000, 'https://a.test/login'),
        navigationSignal(5000, 'https://a.test/saml'),
      ]);
      expect(kinds(timeline)).toEqual(['goto', 'goto']);
    });

    it('judges a reload against a same-URL push dropped after the action', () => {
      const timeline = run([
        navigationSignal(2000, 'https://a.test/a'),
        domSignal(3000, clickPayload()),
        navigationSignal(5000, 'https://a.test/a', { navigationType: 'push' }),
        navigationSignal(6000, 'https://a.test/a', {
          navigationType: 'reload',
          ...pageInitiated,
        }),
      ]);
      expect(kinds(timeline)).toEqual(['goto', 'click']);
    });

    it('keeps one wait-for-url per origin of a page-initiated chain after a click', () => {
      const timeline = run([
        navigationSignal(2000, 'https://sede.test/'),
        domSignal(3000, clickPayload()),
        navigationSignal(
          5000,
          'https://pasarela.clave.test/Proxy2/ServiceProvider',
          pageInitiated,
        ),
        navigationSignal(
          9000,
          'https://pasarela-ident.clave.test/IdP2/AuthenticateCitizen',
          pageInitiated,
        ),
        navigationSignal(
          13_000,
          'https://sede.test/icp/acEntrada',
          pageInitiated,
        ),
      ]);
      expect(timeline.events).toMatchObject([
        { kind: 'goto' },
        { kind: 'click' },
        {
          kind: 'wait-for-url',
          url: 'https://pasarela.clave.test/Proxy2/ServiceProvider',
        },
        {
          kind: 'wait-for-url',
          url: 'https://pasarela-ident.clave.test/IdP2/AuthenticateCitizen',
        },
        { kind: 'wait-for-url', url: 'https://sede.test/icp/acEntrada' },
      ]);
    });

    it('waits for the URL of a reload the click caused', () => {
      const timeline = run([
        navigationSignal(2000, 'https://a.test/a'),
        domSignal(3000, clickPayload()),
        navigationSignal(6000, 'https://a.test/a', {
          navigationType: 'reload',
          ...pageInitiated,
        }),
      ]);
      expect(kinds(timeline)).toEqual(['goto', 'click', 'wait-for-url']);
    });

    it('does not add an entry for an action-triggered reload', () => {
      const timeline = run([
        navigationSignal(1100, 'https://a.test/start', knownEntry(0)),
        domSignal(1200, clickPayload()),
        navigationSignal(1300, 'https://a.test/a', {
          ...knownEntry(1),
          isPageInitiated: true,
        }),
        domSignal(1400, clickPayload()),
        navigationSignal(1500, 'https://a.test/b', {
          ...knownEntry(2),
          isPageInitiated: true,
        }),
        domSignal(1600, clickPayload()),
        navigationSignal(1700, 'https://a.test/b', {
          navigationType: 'reload',
          ...knownEntry(2),
          isPageInitiated: true,
        }),
        navigationSignal(1800, 'https://a.test/a', {
          navigationType: 'back_forward',
          ...knownEntry(1),
        }),
      ]);

      expect(kinds(timeline).slice(-2)).toEqual(['wait-for-url', 'go-back']);
    });

    it('keeps Back to one step after a recorded click replaces the current entry', () => {
      const timeline = run([
        navigationSignal(1100, 'https://a.test/start', knownEntry(0)),
        domSignal(1200, clickPayload()),
        navigationSignal(1300, 'https://a.test/a', {
          ...knownEntry(1),
          isPageInitiated: true,
        }),
        domSignal(1400, clickPayload()),
        navigationSignal(1500, 'https://a.test/b', {
          ...knownEntry(2),
          isPageInitiated: true,
        }),
        domSignal(1600, clickPayload()),
        navigationSignal(1700, 'https://a.test/c', {
          navigationType: 'replace',
          ...knownEntry(2),
          isPageInitiated: true,
        }),
        navigationSignal(1800, 'https://a.test/a', {
          navigationType: 'back_forward',
          ...knownEntry(1),
        }),
      ]);

      expect(kinds(timeline).slice(-2)).toEqual(['wait-for-url', 'go-back']);
    });

    describe('a new entry ID at the same history index', () => {
      const clickedToA = [
        navigationSignal(1100, 'https://a.test/start', {
          entryIndex: 0,
          entryId: 1,
        }),
        domSignal(1200, clickPayload()),
        navigationSignal(1300, 'https://a.test/a', {
          entryIndex: 1,
          entryId: 2,
          isPageInitiated: true,
        }),
      ];
      const backToStart = navigationSignal(9000, 'https://a.test/start', {
        navigationType: 'back_forward',
        entryIndex: 0,
        entryId: 1,
      });

      it('records one Back step after a waited location.replace', () => {
        const timeline = run([
          ...clickedToA,
          navigationSignal(4000, 'https://a.test/b', {
            entryIndex: 1,
            entryId: 3,
            isPageInitiated: true,
          }),
          backToStart,
        ]);

        expect(timeline.events).toMatchObject([
          { kind: 'goto' },
          { kind: 'click' },
          { kind: 'wait-for-url', url: 'https://a.test/b' },
          { kind: 'go-back' },
        ]);
        expect(timeline.events).toHaveLength(4);
      });

      it('records one Back step after an unrecorded same-URL replacement', () => {
        const timeline = run([
          ...clickedToA,
          navigationSignal(4000, 'https://a.test/a', {
            entryIndex: 1,
            entryId: 3,
            isPageInitiated: true,
          }),
          backToStart,
        ]);

        expect(kinds(timeline)).toEqual([
          'goto',
          'click',
          'wait-for-url',
          'go-back',
        ]);
      });

      it('still counts a page-initiated push at the next index', () => {
        const timeline = run([
          ...clickedToA,
          navigationSignal(4000, 'https://a.test/b', {
            entryIndex: 2,
            entryId: 3,
            isPageInitiated: true,
          }),
          backToStart,
        ]);

        expect(kinds(timeline).slice(-2)).toEqual(['go-back', 'go-back']);
      });

      it.each([
        { aIndex: 48, goBacks: 1 },
        { aIndex: 49, goBacks: 2 },
      ])(
        'reads index $aIndex as a replace only below the history cap',
        ({ aIndex, goBacks }) => {
          const timeline = run([
            navigationSignal(1100, 'https://a.test/start', {
              entryIndex: aIndex - 1,
              entryId: 1,
            }),
            domSignal(1200, clickPayload()),
            ...['a', 'b'].map((path, index) =>
              navigationSignal(1300 + index * 2700, `https://a.test/${path}`, {
                entryIndex: aIndex,
                entryId: index + 2,
                isPageInitiated: true,
              }),
            ),
            navigationSignal(9000, 'https://a.test/start', {
              navigationType: 'back_forward',
              entryIndex: 47,
              entryId: 1,
            }),
          ]);

          expect(
            kinds(timeline).filter((kind) => kind === 'go-back'),
          ).toHaveLength(goBacks);
        },
      );
    });

    it('replaces the replay cursor when a waited replace has unknown identity', () => {
      const timeline = run([
        navigationSignal(1100, 'https://a.test/root', {
          entryIndex: 0,
          entryId: 1,
        }),
        domSignal(1200, clickPayload()),
        navigationSignal(1300, 'https://a.test/start', {
          entryIndex: 1,
          entryId: 2,
          isPageInitiated: true,
        }),
        domSignal(1400, clickPayload()),
        navigationSignal(1500, 'https://a.test/replaced', {
          navigationType: 'replace',
          entryIndex: null,
          entryId: null,
          isPageInitiated: true,
        }),
      ]);
      const history = timeline.navigation.get('page1')?.replayHistory;

      expect(history).toEqual({
        entries: [
          { liveEntryId: 1, url: 'https://a.test/root' },
          { liveEntryId: null, url: 'https://a.test/replaced' },
        ],
        currentIndex: 1,
      });
    });

    it('appends a replay position when a waited push has unknown identity', () => {
      const timeline = run([
        navigationSignal(1100, 'https://a.test/root', {
          entryIndex: 0,
          entryId: 1,
        }),
        domSignal(1200, clickPayload()),
        navigationSignal(1300, 'https://a.test/start', {
          entryIndex: 1,
          entryId: 2,
          isPageInitiated: true,
        }),
        domSignal(1400, clickPayload()),
        navigationSignal(1500, 'https://a.test/pushed', {
          navigationType: 'push',
          entryIndex: null,
          entryId: null,
          isPageInitiated: true,
        }),
      ]);
      const history = timeline.navigation.get('page1')?.replayHistory;

      expect(history).toEqual({
        entries: [
          { liveEntryId: 1, url: 'https://a.test/root' },
          { liveEntryId: 2, url: 'https://a.test/start' },
          { liveEntryId: null, url: 'https://a.test/pushed' },
        ],
        currentIndex: 2,
      });
    });

    it('adds no replay position for a same-URL push a paused click explains', () => {
      const recorded = run(
        ['start', 'root', 'a'].map((path, index) =>
          navigationSignal(1100 + index * 100, `https://a.test/${path}`, {
            entryIndex: index,
            entryId: index + 1,
          }),
        ),
      );
      const timeline = [
        navigationSignal(3100, 'https://a.test/a', {
          navigationType: 'push',
          entryIndex: 3,
          entryId: 4,
        }),
        navigationSignal(3200, 'https://a.test/b', {
          entryIndex: 4,
          entryId: 5,
          isPageInitiated: true,
        }),
        navigationSignal(9000, 'https://a.test/root', {
          navigationType: 'back_forward',
          entryIndex: 1,
          entryId: 2,
        }),
      ].reduce<Timeline>(applySignal, {
        ...recorded,
        pendingPausedNavigationTriggers: new Set(['page1']),
        resumedAtMs: 3000,
      });

      expect(kinds(timeline).slice(-3)).toEqual(['goto', 'go-back', 'go-back']);
    });

    it('keeps a replay position for a quiet push whose entry ID is unknown', () => {
      const timeline = run([
        navigationSignal(1100, 'https://a.test/start', {
          entryIndex: 0,
          entryId: 1,
        }),
        navigationSignal(3000, 'https://a.test/a', {
          entryIndex: 1,
          entryId: 2,
        }),
        navigationSignal(5000, 'https://a.test/a', {
          navigationType: 'push',
          entryIndex: null,
          entryId: null,
        }),
        navigationSignal(7000, 'https://a.test/b', {
          entryIndex: 3,
          entryId: 4,
        }),
        navigationSignal(9000, 'https://a.test/start', {
          navigationType: 'back_forward',
          entryIndex: 0,
          entryId: 1,
        }),
      ]);

      expect(kinds(timeline)).toEqual([
        'goto',
        'goto',
        'goto',
        'go-back',
        'go-back',
        'go-back',
      ]);
    });

    it('adds no replay position for a quiet replace whose entry ID is unknown', () => {
      const timeline = run([
        navigationSignal(1100, 'https://a.test/start', {
          entryIndex: 0,
          entryId: 1,
        }),
        navigationSignal(3000, 'https://a.test/start', {
          navigationType: 'replace',
          entryIndex: null,
          entryId: null,
        }),
      ]);

      expect(timeline.navigation.get('page1')?.replayHistory.entries).toEqual([
        { liveEntryId: null, url: 'https://a.test/start' },
      ]);
    });

    it('adds no replay position for a quiet reload, whatever its IDs', () => {
      const timeline = run([
        ...['root', 'start', 'a'].map((path, index) =>
          navigationSignal(1100 + index * 2000, `https://a.test/${path}`, {
            ...knownEntry(index),
          }),
        ),
        navigationSignal(7000, 'https://a.test/a', {
          navigationType: 'reload',
          entryIndex: null,
          isPageInitiated: true,
        }),
        navigationSignal(9000, 'https://a.test/b', knownEntry(3)),
        navigationSignal(11_000, 'https://a.test/start', {
          navigationType: 'back_forward',
          ...knownEntry(1),
        }),
      ]);

      expect(kinds(timeline).slice(-3)).toEqual(['goto', 'go-back', 'go-back']);
    });
  });

  describe('a self-reload and actions in other tabs', () => {
    const selfReload = {
      navigationType: 'reload',
      isPageInitiated: true,
    } as const;

    it('drops the self-reload of a page when only another tab was acted on', () => {
      const timeline = run([
        navigationSignal(2000, 'https://dash.test/'),
        pageOpenedSignal(3000, 'page2', 'https://other.test/'),
        domSignal(60_700, clickPayload(), { pageId: 'page2' }),
        navigationSignal(61_000, 'https://dash.test/', selfReload),
      ]);
      expect(kinds(timeline)).toEqual(['goto', 'page-opened', 'click']);
    });

    it('still waits for the URL when the same page was acted on', () => {
      const timeline = run([
        navigationSignal(2000, 'https://dash.test/'),
        pageOpenedSignal(3000, 'page2', 'https://other.test/'),
        domSignal(60_700, clickPayload(), { pageId: 'page1' }),
        navigationSignal(61_000, 'https://dash.test/', selfReload),
      ]);
      expect(kinds(timeline)).toEqual([
        'goto',
        'page-opened',
        'click',
        'wait-for-url',
      ]);
    });
  });

  describe('pages', () => {
    it('records a tab opened by an action with its opener', () => {
      const timeline = run([
        domSignal(5000, clickPayload()),
        pageOpenedSignal(5300, 'page2', 'https://a.test/popup'),
      ]);
      expect(timeline.events[1]).toEqual({
        kind: 'page-opened',
        offsetMs: 4300,
        pageId: 'page2',
        openerPageId: 'page1',
        cause: 'action',
        url: 'https://a.test/popup',
      });
    });

    it.each([
      { when: 'a recorded action just ran', clickAt: 5000, cause: 'action' },
      { when: 'no recent action ran', clickAt: 3000, cause: 'user' },
    ])(
      'gives a popup whose opener is unknown the $cause cause when $when',
      ({ clickAt, cause }) => {
        const timeline = run([
          domSignal(clickAt, clickPayload()),
          {
            kind: 'page-opened',
            receivedAt: 5300,
            pageId: 'page2',
            openerPageId: null,
            url: 'about:blank',
          },
        ]);
        expect(timeline.events).toContainEqual(
          expect.objectContaining({ kind: 'page-opened', cause }),
        );
      },
    );

    it.each([
      { opening: 'reported', openingUrl: 'https://a.test/a', goto: ['goto'] },
      { opening: 'blank', openingUrl: 'about:blank', goto: [] },
    ])(
      'adopts a first seen popup navigation as its opening only after a blank one ($opening)',
      ({ openingUrl, goto }) => {
        const start = run([domSignal(1900, clickPayload())]);
        const paused = [
          pageOpenedSignal(2100, 'page2', openingUrl),
          navigationSignal(2200, 'https://a.test/b', { pageId: 'page2' }),
        ].reduce(applyGatedSignal, pauseTimeline(start, 2000));
        const resumed = resumeTimeline(paused, 3000);
        expect(kinds(resumed).slice(1)).toEqual(['page-opened', ...goto]);
      },
    );

    it('records a tab nobody clicked for as opened by the user', () => {
      const timeline = run([pageOpenedSignal(9000, 'page2')]);
      expect(timeline.events).toMatchObject([{ cause: 'user' }]);
    });

    it('does not repeat the page-opened URL as a goto', () => {
      const timeline = run([
        pageOpenedSignal(9000, 'page2', 'https://a.test/popup'),
        navigationSignal(9100, 'https://a.test/popup', { pageId: 'page2' }),
      ]);
      expect(kinds(timeline)).toEqual(['page-opened']);
    });

    it('maps an action-opened popup URL before a later Back traversal', () => {
      const timeline = run([
        domSignal(5000, clickPayload()),
        pageOpenedSignal(5300, 'page2', 'https://a.test/popup'),
        navigationSignal(5400, 'https://a.test/popup', {
          pageId: 'page2',
          ...knownEntry(0),
        }),
        domSignal(5600, clickPayload(), { pageId: 'page2' }),
        navigationSignal(6000, 'https://a.test/next', {
          pageId: 'page2',
          ...knownEntry(1),
          isPageInitiated: true,
        }),
        navigationSignal(9000, 'https://a.test/popup', {
          pageId: 'page2',
          ...knownEntry(0),
          navigationType: 'back_forward',
        }),
      ]);

      expect(timeline.events.slice(-2)).toMatchObject([
        { kind: 'wait-for-url', url: 'https://a.test/next' },
        { kind: 'go-back' },
      ]);
    });

    it('waits for the first URL an action-opened blank popup navigates to', () => {
      const timeline = run([
        domSignal(5000, clickPayload()),
        pageOpenedSignal(5300, 'page2', 'about:blank'),
        navigationSignal(5500, 'https://a.test/real', { pageId: 'page2' }),
      ]);

      expect(timeline.events.slice(1)).toMatchObject([
        { kind: 'page-opened', pageId: 'page2', cause: 'action' },
        { kind: 'wait-for-url', pageId: 'page2', url: 'https://a.test/real' },
      ]);
    });

    it('does record a different URL the new tab navigates to', () => {
      const timeline = run([
        pageOpenedSignal(9000, 'page2', 'about:blank'),
        navigationSignal(15_000, 'https://a.test/real', { pageId: 'page2' }),
      ]);
      expect(kinds(timeline)).toEqual(['page-opened', 'goto']);
    });

    it('records a closed tab while another stays open', () => {
      const timeline = run([
        pageOpenedSignal(2000, 'page2'),
        pageClosedSignal(9000, 'page2'),
      ]);
      expect(kinds(timeline)).toEqual(['page-opened', 'page-closed']);
      expect(timeline.hasEnded).toBe(false);
    });

    it('ends the timeline when the last page closes, without recording it', () => {
      const timeline = run([
        domSignal(2000, clickPayload()),
        pageClosedSignal(9000, 'page1'),
      ]);
      expect(kinds(timeline)).toEqual(['click']);
      expect(timeline.hasEnded).toBe(true);
    });
  });

  describe('coalescing', () => {
    it('merges typing into one fill', () => {
      const timeline = run([
        domSignal(2000, inputPayload('h')),
        domSignal(2100, inputPayload('he')),
        domSignal(2200, inputPayload('hey')),
      ]);
      expect(timeline.events).toMatchObject([
        { kind: 'fill', value: 'hey', offsetMs: 1200 },
      ]);
    });
  });

  describe('ignored signals', () => {
    it('leaves the timeline alone for a dialog or browser signal', () => {
      const timeline = run([
        { kind: 'browser-closed', receivedAt: 2000, pageId: 'page1' },
      ]);
      expect(timeline.events).toEqual([]);
    });
  });

  describe('applyDialogAnswer', () => {
    it('adds the answered dialog at the time of the answer', () => {
      const before = run([domSignal(2000, clickPayload())]);
      const after = applyDialogAnswer(before, {
        dialog: {
          pageId: 'page1',
          dialogType: 'prompt',
          message: 'Name?',
          defaultValue: '',
          ordinal: 1,
        },
        answer: { action: 'accept', promptText: 'abc' },
        nowMs: 3000,
      });
      expect(after.events[1]).toMatchObject({
        kind: 'dialog',
        offsetMs: 2000,
        action: 'accept',
        promptText: 'abc',
      });
    });
  });
});
