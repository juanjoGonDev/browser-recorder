import { describe, expect, it } from 'vitest';
import type {
  NavigationHistory,
  NavigationInput,
} from '../../../src/recording-capture/domain/classify-navigation.ts';
import {
  classifyNavigation,
  classifyPageOpenCause,
} from '../../../src/recording-capture/domain/classify-navigation.ts';

const SAME_URL = 'https://a.test/x';

const idle: NavigationHistory = {
  lastActionAtMs: null,
  lastPageActionAtMs: null,
  lastNavigationAtMs: null,
  currentUrl: SAME_URL,
  previousEntryIndex: 3,
};

function navigation(overrides: Partial<NavigationInput>): NavigationInput {
  return {
    navigationType: 'navigate',
    url: 'https://a.test/y',
    entryIndex: 4,
    nowMs: 10_000,
    isPageInitiated: false,
    ...overrides,
  };
}

describe('src/recording-capture/domain/classify-navigation.ts', () => {
  describe('a navigation with no preceding action', () => {
    it('is a goto', () => {
      expect(classifyNavigation(navigation({}), idle)).toEqual([
        { kind: 'goto', url: 'https://a.test/y' },
      ]);
    });

    it('is a goto to the same URL as well, it is never dropped', () => {
      const input = navigation({ url: 'https://a.test/x' });
      expect(classifyNavigation(input, idle)).toEqual([
        { kind: 'goto', url: 'https://a.test/x' },
      ]);
    });

    it('treats an unknown navigation type as a goto', () => {
      const input = navigation({ navigationType: 'unknown' });
      expect(classifyNavigation(input, idle)).toEqual([
        { kind: 'goto', url: 'https://a.test/y' },
      ]);
    });
  });

  describe('an action-triggered navigation', () => {
    it('waits for the URL when the action was under 1000 ms ago', () => {
      const history = { ...idle, lastActionAtMs: 9_001 };
      expect(classifyNavigation(navigation({}), history)).toEqual([
        { kind: 'wait-for-url', url: 'https://a.test/y' },
      ]);
    });

    it('is a goto once the action is 1000 ms old', () => {
      const history = { ...idle, lastActionAtMs: 9_000 };
      expect(classifyNavigation(navigation({}), history)).toEqual([
        { kind: 'goto', url: 'https://a.test/y' },
      ]);
    });

    it('keeps a same-URL push after an action', () => {
      const history = { ...idle, lastActionAtMs: 9_500 };
      const input = navigation({ navigationType: 'push', url: SAME_URL });
      expect(classifyNavigation(input, history)).toEqual([
        { kind: 'wait-for-url', url: 'https://a.test/x' },
      ]);
    });
  });

  describe('a redirect', () => {
    it('waits for the URL when the page navigated under 1500 ms ago', () => {
      const history = { ...idle, lastNavigationAtMs: 8_501 };
      expect(classifyNavigation(navigation({}), history)).toEqual([
        { kind: 'wait-for-url', url: 'https://a.test/y' },
      ]);
    });

    it('is a goto once the previous navigation is 1500 ms old', () => {
      const history = { ...idle, lastNavigationAtMs: 8_500 };
      expect(classifyNavigation(navigation({}), history)).toEqual([
        { kind: 'goto', url: 'https://a.test/y' },
      ]);
    });

    it('is not a redirect when an action happened after the previous navigation', () => {
      const history = {
        ...idle,
        lastNavigationAtMs: 8_800,
        lastActionAtMs: 8_900,
        lastPageActionAtMs: 8_900,
      };
      const input = navigation({ nowMs: 10_000 });
      expect(classifyNavigation(input, history)).toEqual([
        { kind: 'goto', url: 'https://a.test/y' },
      ]);
    });
  });

  describe('the redirect window counts actions on any page', () => {
    const redirectedHistory: NavigationHistory = {
      ...idle,
      lastNavigationAtMs: 8_800,
    };

    it('is not a redirect when the action since the previous navigation was in another tab', () => {
      const history = {
        ...redirectedHistory,
        lastActionAtMs: 8_900,
        lastPageActionAtMs: null,
      };
      expect(classifyNavigation(navigation({}), history)).toEqual([
        { kind: 'goto', url: 'https://a.test/y' },
      ]);
    });

    it('is a redirect when the last action on any page came before the previous navigation', () => {
      const history = {
        ...redirectedHistory,
        lastActionAtMs: 8_000,
        lastPageActionAtMs: null,
      };
      expect(classifyNavigation(navigation({}), history)).toEqual([
        { kind: 'wait-for-url', url: 'https://a.test/y' },
      ]);
    });
  });

  describe('per-session path parameters in a waited URL', () => {
    it('are dropped from a page-initiated hop so the replay can match another session', () => {
      const input = navigation({
        url: 'https://idp.test/sso/login;jsessionid=AB12',
        isPageInitiated: true,
      });
      expect(classifyNavigation(input, idle)).toEqual([
        { kind: 'wait-for-url', url: 'https://idp.test/sso/login' },
      ]);
    });

    it('are kept in a goto, which opens the exact address the user typed', () => {
      const input = navigation({ url: 'https://idp.test/a;jsessionid=AB12' });
      expect(classifyNavigation(input, idle)).toEqual([
        { kind: 'goto', url: 'https://idp.test/a;jsessionid=AB12' },
      ]);
    });
  });

  describe('reload, back and forward', () => {
    it('records a reload even right after an action', () => {
      const history = { ...idle, lastActionAtMs: 9_900 };
      const input = navigation({ navigationType: 'reload', url: SAME_URL });
      expect(classifyNavigation(input, history)).toEqual([{ kind: 'reload' }]);
    });

    it.each(['back_forward', 'traverse'] as const)(
      'records go-back for a %s one entry back',
      (navigationType) => {
        const input = navigation({ navigationType, entryIndex: 2 });
        expect(classifyNavigation(input, idle)).toEqual([{ kind: 'go-back' }]);
      },
    );

    it('records go-forward one entry forward, with no wait-for-url beside it', () => {
      const history = { ...idle, lastActionAtMs: 9_900 };
      const input = navigation({ navigationType: 'traverse', entryIndex: 4 });
      expect(classifyNavigation(input, history)).toEqual([
        { kind: 'go-forward' },
      ]);
    });

    it('repeats go-back for a multi-entry jump', () => {
      const input = navigation({ navigationType: 'traverse', entryIndex: 0 });
      expect(classifyNavigation(input, idle)).toEqual([
        { kind: 'go-back' },
        { kind: 'go-back' },
        { kind: 'go-back' },
      ]);
    });

    it('repeats go-forward for a multi-entry jump', () => {
      const input = navigation({ navigationType: 'traverse', entryIndex: 5 });
      expect(classifyNavigation(input, idle)).toEqual([
        { kind: 'go-forward' },
        { kind: 'go-forward' },
      ]);
    });

    it.each([
      [
        'an unknown entry index',
        navigation({ navigationType: 'traverse', entryIndex: null }),
        idle,
      ],
      [
        'an unknown previous index',
        navigation({ navigationType: 'traverse' }),
        { ...idle, previousEntryIndex: null },
      ],
      [
        'no index change',
        navigation({ navigationType: 'back_forward', entryIndex: 3 }),
        idle,
      ],
    ])('falls back to goto with %s', (_label, input, history) => {
      expect(classifyNavigation(input, history)).toEqual([
        { kind: 'goto', url: 'https://a.test/y' },
      ]);
    });
  });

  describe('a same-document navigation without an action', () => {
    it.each(['push', 'replace'] as const)(
      'drops a same-URL %s',
      (navigationType) => {
        const input = navigation({ navigationType, url: SAME_URL });
        expect(classifyNavigation(input, idle)).toEqual([]);
      },
    );

    it('keeps a push to a different URL as a goto', () => {
      const input = navigation({ navigationType: 'push' });
      expect(classifyNavigation(input, idle)).toEqual([
        { kind: 'goto', url: 'https://a.test/y' },
      ]);
    });
  });

  describe('a page-initiated navigation to another URL', () => {
    it.each([
      ['2.5 s', 7_500, 'https://a.test/saml'],
      ['10 s', 0, 'https://b.test/idp'],
    ])(
      'waits for the URL %s after the previous navigation',
      (_label, lastNavigationAtMs, url) => {
        const history = { ...idle, lastNavigationAtMs };
        const input = navigation({ url, isPageInitiated: true });
        expect(classifyNavigation(input, history)).toEqual([
          { kind: 'wait-for-url', url },
        ]);
      },
    );

    it('waits for the URL even after an old action', () => {
      const history = {
        ...idle,
        lastNavigationAtMs: 1_000,
        lastPageActionAtMs: 2_000,
      };
      const input = navigation({ isPageInitiated: true });
      expect(classifyNavigation(input, history)).toEqual([
        { kind: 'wait-for-url', url: 'https://a.test/y' },
      ]);
    });
  });

  describe('a page-initiated reload or same-URL navigation', () => {
    const reload = navigation({
      navigationType: 'reload',
      url: SAME_URL,
      isPageInitiated: true,
    });
    const sameUrl = navigation({ url: SAME_URL, isPageInitiated: true });

    it.each([
      ['reload', reload],
      ['same-URL navigation', sameUrl],
    ])('drops a %s when no action came since the page loaded', (_l, input) => {
      const history = { ...idle, lastNavigationAtMs: 8_800 };
      expect(classifyNavigation(input, history)).toEqual([]);
    });

    it.each([
      ['reload', reload],
      ['same-URL navigation', sameUrl],
    ])('waits for the URL of a %s after an action', (_l, input) => {
      const history = {
        ...idle,
        lastNavigationAtMs: 8_000,
        lastActionAtMs: 8_500,
        lastPageActionAtMs: 8_500,
      };
      expect(classifyNavigation(input, history)).toEqual([
        { kind: 'wait-for-url', url: SAME_URL },
      ]);
    });

    it('treats an action before the page loaded as not acted since', () => {
      const history = {
        ...idle,
        lastNavigationAtMs: 9_000,
        lastActionAtMs: 8_500,
        lastPageActionAtMs: 8_500,
      };
      expect(classifyNavigation(reload, history)).toEqual([]);
    });
  });

  describe('the page-initiated flag on other navigation types', () => {
    it.each(['push', 'replace'] as const)(
      'keeps a flagged %s to a different URL time-based, as a goto',
      (navigationType) => {
        const history = { ...idle, lastNavigationAtMs: 5_000 };
        const input = {
          ...navigation({ navigationType }),
          isPageInitiated: true,
        };
        expect(classifyNavigation(input, history)).toEqual([
          { kind: 'goto', url: 'https://a.test/y' },
        ]);
      },
    );

    it.each(['push', 'replace', 'unknown'] as const)(
      'changes nothing for a %s',
      (navigationType) => {
        const history = { ...idle, lastNavigationAtMs: 5_000 };
        const input = navigation({ navigationType, url: SAME_URL });
        const flagged = { ...input, isPageInitiated: true };
        expect(classifyNavigation(flagged, history)).toEqual(
          classifyNavigation(input, history),
        );
        expect(classifyNavigation(flagged, history)).not.toEqual([
          { kind: 'wait-for-url', url: SAME_URL },
        ]);
      },
    );

    it.each(['back_forward', 'traverse'] as const)(
      'keeps go-back for a flagged %s',
      (navigationType) => {
        const input = navigation({
          navigationType,
          entryIndex: 2,
          isPageInitiated: true,
        });
        expect(classifyNavigation(input, idle)).toEqual([{ kind: 'go-back' }]);
      },
    );
  });

  describe('without the page-initiated flag', () => {
    it('keeps a reload as reload', () => {
      const input = navigation({ navigationType: 'reload', url: SAME_URL });
      expect(classifyNavigation(input, idle)).toEqual([{ kind: 'reload' }]);
    });

    it('records a typed URL 5 s after the previous navigation as goto', () => {
      const history = { ...idle, lastNavigationAtMs: 5_000 };
      expect(classifyNavigation(navigation({}), history)).toEqual([
        { kind: 'goto', url: 'https://a.test/y' },
      ]);
    });

    it('waits for the URL when a click is followed by a navigation within 1000 ms', () => {
      const history = { ...idle, lastActionAtMs: 9_500 };
      expect(classifyNavigation(navigation({}), history)).toEqual([
        { kind: 'wait-for-url', url: 'https://a.test/y' },
      ]);
    });
  });

  describe('classifyPageOpenCause', () => {
    it('is an action when one happened under 1000 ms ago', () => {
      expect(classifyPageOpenCause(9_500, 10_000)).toBe('action');
    });

    it('is the user when the last action is older or there was none', () => {
      expect(classifyPageOpenCause(9_000, 10_000)).toBe('user');
      expect(classifyPageOpenCause(null, 10_000)).toBe('user');
    });
  });

  describe('whether the user acted since the previous navigation', () => {
    const flaggedReload = navigation({
      navigationType: 'reload',
      url: SAME_URL,
      isPageInitiated: true,
    });
    const waitForSameUrl = [{ kind: 'wait-for-url', url: SAME_URL }];

    it('does not count an action at the very moment of the navigation', () => {
      const history = {
        ...idle,
        lastNavigationAtMs: 5_000,
        lastPageActionAtMs: 5_000,
      };
      expect(classifyNavigation(flaggedReload, history)).toEqual([]);
    });

    it('counts an action one millisecond after the navigation', () => {
      const history = {
        ...idle,
        lastNavigationAtMs: 5_000,
        lastPageActionAtMs: 5_001,
      };
      expect(classifyNavigation(flaggedReload, history)).toEqual(
        waitForSameUrl,
      );
    });

    it('counts any action when the page has no previous navigation', () => {
      const history = { ...idle, lastPageActionAtMs: 0 };
      expect(classifyNavigation(flaggedReload, history)).toEqual(
        waitForSameUrl,
      );
    });

    it('ignores an action on another page', () => {
      const history = {
        ...idle,
        lastNavigationAtMs: 5_000,
        lastActionAtMs: 9_700,
        lastPageActionAtMs: null,
      };
      expect(classifyNavigation(flaggedReload, history)).toEqual([]);
    });

    it('counts nothing when the user never acted', () => {
      const history = { ...idle, lastNavigationAtMs: 5_000 };
      expect(classifyNavigation(flaggedReload, history)).toEqual([]);
      expect(classifyNavigation(flaggedReload, idle)).toEqual([]);
    });

    it('treats an action at the navigation time as no action for a redirect', () => {
      const history = {
        ...idle,
        lastNavigationAtMs: 9_000,
        lastPageActionAtMs: 9_000,
      };
      const input = navigation({ url: 'https://a.test/y' });
      expect(classifyNavigation(input, history)).toEqual([
        { kind: 'wait-for-url', url: 'https://a.test/y' },
      ]);
    });
  });
});
