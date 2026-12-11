import { describe, expect, it } from 'vitest';
import { reconcilePages } from '../../../src/recording-capture/domain/reconcile-pages.ts';
import type {
  PageState,
  PageStates,
} from '../../../src/recording-capture/domain/reconcile-pages.ts';
import type { PageId } from '../../../src/shared/domain/recording-event.ts';

const OFFSET = 4200;

function open(
  url: string | null,
  openerPageId: PageId | null = null,
): PageState {
  return { url, isOpen: true, openerPageId };
}

function closed(url: string | null): PageState {
  return { url, isOpen: false, openerPageId: null };
}

function states(entries: readonly [PageId, PageState][]): PageStates {
  return new Map(entries);
}

function reconcile(
  recorded: PageStates,
  current: PageStates,
  offsetMs = OFFSET,
) {
  return reconcilePages({ recorded, current, offsetMs });
}

describe('src/recording-capture/domain/reconcile-pages.ts', () => {
  describe('navigations', () => {
    it('adds one goto to the last URL of a page whose URL changed', () => {
      const recorded = states([['page1', open('https://a.test/')]]);
      const current = states([['page1', open('https://a.test/final')]]);
      expect(reconcile(recorded, current)).toEqual([
        {
          kind: 'goto',
          pageId: 'page1',
          url: 'https://a.test/final',
          offsetMs: OFFSET,
        },
      ]);
    });

    it('adds one goto per changed page and none for an unchanged one', () => {
      const recorded = states([
        ['page1', open('https://a.test/')],
        ['page2', open('https://b.test/')],
        ['page3', open('https://c.test/')],
      ]);
      const current = states([
        ['page1', open('https://a.test/next')],
        ['page2', open('https://b.test/')],
        ['page3', open('https://c.test/other')],
      ]);
      const events = reconcile(recorded, current);
      expect(events).toMatchObject([
        { kind: 'goto', pageId: 'page1', url: 'https://a.test/next' },
        { kind: 'goto', pageId: 'page3', url: 'https://c.test/other' },
      ]);
    });

    it('goes to the first real URL of a page that had none recorded', () => {
      const recorded = states([['page1', open(null)]]);
      const current = states([['page1', open('https://a.test/')]]);
      expect(reconcile(recorded, current)).toMatchObject([
        { kind: 'goto', url: 'https://a.test/' },
      ]);
    });

    it('adds nothing for a page still blank', () => {
      const recorded = states([['page1', open(null)]]);
      const current = states([['page1', open('about:blank')]]);
      expect(reconcile(recorded, current)).toEqual([]);
    });

    it('adds nothing for a page that did not change', () => {
      const same = states([['page1', open('https://a.test/')]]);
      expect(reconcile(same, same)).toEqual([]);
    });
  });

  describe('opened pages', () => {
    it('does not goto an action popup URL already produced by its opening action', () => {
      const popup = {
        url: 'https://a.test/post-result',
        isOpen: true,
        openerPageId: 'page1',
        cause: 'action',
        openingUrl: 'about:blank',
        actionOpenedUrl: 'https://a.test/post-result',
      } as PageState;

      expect(reconcile(states([]), states([['page2', popup]]))).toEqual([
        {
          kind: 'page-opened',
          pageId: 'page2',
          openerPageId: 'page1',
          cause: 'action',
          url: 'about:blank',
          offsetMs: OFFSET,
        },
      ]);
    });

    it('goes to a later URL change after an action opened the popup', () => {
      const popup = {
        url: 'https://a.test/later',
        isOpen: true,
        openerPageId: 'page1',
        cause: 'action',
        openingUrl: 'about:blank',
        actionOpenedUrl: 'https://a.test/post-result',
      } as PageState;

      expect(reconcile(states([]), states([['page2', popup]]))).toMatchObject([
        { kind: 'page-opened', cause: 'action' },
        { kind: 'goto', url: 'https://a.test/later' },
      ]);
    });

    it('adds page-opened by the user and a goto for a page with a URL', () => {
      const recorded = states([['page1', open('https://a.test/')]]);
      const current = states([
        ['page1', open('https://a.test/')],
        ['page2', open('https://b.test/', 'page1')],
      ]);
      expect(reconcile(recorded, current)).toEqual([
        {
          kind: 'page-opened',
          pageId: 'page2',
          openerPageId: 'page1',
          cause: 'user',
          url: 'about:blank',
          offsetMs: OFFSET,
        },
        {
          kind: 'goto',
          pageId: 'page2',
          url: 'https://b.test/',
          offsetMs: OFFSET,
        },
      ]);
    });

    it('adds only page-opened for a page that is still blank', () => {
      const recorded = states([['page1', open('https://a.test/')]]);
      const current = states([
        ['page1', open('https://a.test/')],
        ['page2', open('about:blank', 'page1')],
      ]);
      expect(reconcile(recorded, current)).toMatchObject([
        { kind: 'page-opened', pageId: 'page2' },
      ]);
    });
  });

  describe('closed pages', () => {
    it('adds page-closed for a recorded page that closed', () => {
      const recorded = states([
        ['page1', open('https://a.test/')],
        ['page2', open('https://b.test/')],
      ]);
      const current = states([
        ['page1', open('https://a.test/')],
        ['page2', closed('https://b.test/')],
      ]);
      expect(reconcile(recorded, current)).toEqual([
        { kind: 'page-closed', pageId: 'page2', offsetMs: OFFSET },
      ]);
    });

    it('adds nothing for a page that opened and closed while paused', () => {
      const recorded = states([['page1', open('https://a.test/')]]);
      const current = states([
        ['page1', open('https://a.test/')],
        ['page2', closed('https://b.test/')],
      ]);
      expect(reconcile(recorded, current)).toEqual([]);
    });

    it('binds then closes a transient popup opened by a recorded action', () => {
      const recorded = states([['page1', open('https://a.test/')]]);
      const popup = {
        url: 'https://b.test/result',
        isOpen: false,
        openerPageId: 'page1',
        cause: 'action',
        openingUrl: 'about:blank',
        actionOpenedUrl: 'https://b.test/result',
      } as PageState;

      expect(
        reconcile(
          recorded,
          states([
            ['page1', open('https://a.test/')],
            ['page2', popup],
          ]),
        ),
      ).toEqual([
        {
          kind: 'page-opened',
          pageId: 'page2',
          openerPageId: 'page1',
          cause: 'action',
          url: 'about:blank',
          offsetMs: OFFSET,
        },
        { kind: 'page-closed', pageId: 'page2', offsetMs: OFFSET },
      ]);
    });

    it('skips the final navigation of a transient popup that already closed', () => {
      const popup = {
        url: 'https://c.test/elsewhere',
        isOpen: false,
        openerPageId: 'page1',
        cause: 'action',
        openingUrl: 'about:blank',
        actionOpenedUrl: 'https://b.test/result',
      } as PageState;
      const kinds = reconcile(
        states([['page1', open('https://a.test/')]]),
        states([
          ['page1', open('https://a.test/')],
          ['page2', popup],
        ]),
      ).map((event) => `${event.kind}:${event.pageId}`);

      expect(kinds).toEqual(['page-opened:page2', 'page-closed:page2']);
    });

    it('adds nothing for a page that was already closed', () => {
      const same = states([
        ['page1', open('https://a.test/')],
        ['page2', closed('https://b.test/')],
      ]);
      expect(reconcile(same, same)).toEqual([]);
    });

    it('puts every closing after the openings and navigations', () => {
      const recorded = states([
        ['page1', open('https://a.test/')],
        ['page2', open('https://b.test/')],
      ]);
      const current = states([
        ['page1', closed('https://a.test/')],
        ['page2', open('https://b.test/next')],
        ['page3', open('about:blank', 'page2')],
      ]);
      const kinds = reconcile(recorded, current).map(
        (event) => `${event.kind}:${event.pageId}`,
      );
      expect(kinds).toEqual([
        'goto:page2',
        'page-opened:page3',
        'page-closed:page1',
      ]);
    });

    it('closes a transient action popup after later openings and navigations', () => {
      const popup = {
        url: 'https://b.test/result',
        isOpen: false,
        openerPageId: 'page1',
        cause: 'action',
        actionOpenedUrl: 'https://b.test/result',
      } as PageState;
      const current = states([
        ['page1', open('https://a.test/')],
        ['page2', popup],
        ['page3', open('https://c.test/')],
      ]);
      const kinds = reconcile(
        states([['page1', open('https://a.test/')]]),
        current,
      ).map((event) => `${event.kind}:${event.pageId}`);
      expect(kinds).toEqual([
        'page-opened:page2',
        'page-opened:page3',
        'goto:page3',
        'page-closed:page2',
      ]);
    });
  });
});
