import { describe, expect, it } from 'vitest';

import type {
  PageId,
  RecordingEvent,
} from '../../../src/shared/domain/recording-event.ts';
import { navigationEffects } from '../../../src/tui/domain/step-navigation.ts';
import { clickAt, visibleIf } from '../../support/tui-fixtures.ts';

function on(pageId: PageId, event: RecordingEvent): RecordingEvent {
  return { ...event, pageId };
}

function waitFor(pageId: PageId = 'page1'): RecordingEvent {
  return {
    kind: 'wait-for-url',
    offsetMs: 0,
    pageId,
    url: 'https://shop.test/next',
  };
}

const HOVER: RecordingEvent = {
  kind: 'hover',
  offsetMs: 0,
  pageId: 'page1',
  target: {
    locator: { kind: 'css', selector: 'nav' },
    nth: null,
    framePath: [],
    description: 'Menu',
  },
};
const GOTO: RecordingEvent = {
  kind: 'goto',
  offsetMs: 0,
  pageId: 'page1',
  url: 'https://shop.test/',
};

describe('src/tui/domain/step-navigation.ts', () => {
  it('names what navigation steps do by themselves', () => {
    const steps: RecordingEvent[] = [
      GOTO,
      { kind: 'reload', offsetMs: 0, pageId: 'page1' },
      { kind: 'go-back', offsetMs: 0, pageId: 'page1' },
      { kind: 'go-forward', offsetMs: 0, pageId: 'page1' },
      {
        kind: 'page-opened',
        offsetMs: 0,
        pageId: 'page2',
        openerPageId: 'page1',
        cause: 'action',
        url: 'https://shop.test/',
      },
      { kind: 'page-closed', offsetMs: 0, pageId: 'page2' },
      clickAt(0),
    ];
    expect(navigationEffects(steps).map((effect) => effect.kind)).toEqual([
      'loads',
      'reloads',
      'back',
      'forward',
      'opens-tab',
      'closes-tab',
      'none',
    ]);
  });

  it('links a wait-for-url to the click that made the page navigate', () => {
    expect(navigationEffects([GOTO, clickAt(0), waitFor()])).toEqual([
      { kind: 'loads' },
      { kind: 'navigates', waitIndex: 2 },
      { kind: 'waits', triggerIndex: 1 },
    ]);
  });

  it('skips passive steps when looking for the trigger', () => {
    expect(navigationEffects([clickAt(0), HOVER, waitFor()])).toEqual([
      { kind: 'navigates', waitIndex: 2 },
      { kind: 'none' },
      { kind: 'waits', triggerIndex: 0 },
    ]);
  });

  it('looks for the trigger on the same tab only', () => {
    const effects = navigationEffects([
      clickAt(0),
      on('page2', clickAt(0)),
      waitFor('page1'),
    ]);
    expect(effects[2]).toEqual({ kind: 'waits', triggerIndex: 0 });
    expect(effects[1]).toEqual({ kind: 'none' });
  });

  it('keeps a goto as loading when a redirect waits after it', () => {
    expect(navigationEffects([GOTO, waitFor()])).toEqual([
      { kind: 'loads' },
      { kind: 'waits', triggerIndex: 0 },
    ]);
  });

  it('points the trigger at the first of consecutive hops', () => {
    expect(navigationEffects([clickAt(0), waitFor(), waitFor()])).toEqual([
      { kind: 'navigates', waitIndex: 1 },
      { kind: 'waits', triggerIndex: 0 },
      { kind: 'waits', triggerIndex: 0 },
    ]);
  });

  it('tells whether an action before a popup can open it', () => {
    const popup: RecordingEvent = {
      kind: 'page-opened',
      offsetMs: 0,
      pageId: 'page2',
      openerPageId: 'page1',
      cause: 'action',
      url: 'https://shop.test/chat',
    };
    expect(navigationEffects([clickAt(0), popup])[1]).toEqual({
      kind: 'opens-tab',
      hasOpener: true,
    });
    expect(navigationEffects([GOTO, popup])[1]).toEqual({
      kind: 'opens-tab',
      hasOpener: false,
    });
  });

  it('reports a wait-for-url that no earlier step can cause', () => {
    expect(navigationEffects([HOVER, waitFor()])).toEqual([
      { kind: 'none' },
      { kind: 'waits', triggerIndex: null },
    ]);
  });

  it('lets a wait and a popup see only the steps on their own path', () => {
    const popup: RecordingEvent = {
      kind: 'page-opened',
      offsetMs: 0,
      pageId: 'page2',
      openerPageId: 'page1',
      cause: 'action',
      url: 'https://shop.test/chat',
    };
    const effects = navigationEffects([
      visibleIf(0, [clickAt(0)], [waitFor(), popup]),
    ]);
    expect(effects.map((effect) => effect.kind)).toEqual([
      'none',
      'none',
      'waits',
      'opens-tab',
    ]);
    expect(effects[2]).toEqual({ kind: 'waits', triggerIndex: null });
    expect(effects[3]).toEqual({ kind: 'opens-tab', hasOpener: false });
  });

  it('points a wait after an if at the latest step of either branch', () => {
    const effects = navigationEffects([
      visibleIf(0, [clickAt(0)], [clickAt(1)]),
      waitFor(),
    ]);
    expect(effects[3]).toEqual({ kind: 'waits', triggerIndex: 2 });
    expect(effects[2]).toEqual({ kind: 'navigates', waitIndex: 3 });
  });
});
