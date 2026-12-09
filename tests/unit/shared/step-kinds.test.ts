import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  armsNavigation,
  isFollowUp,
  isPassive,
} from '../../../src/shared/domain/step-kinds.ts';
import { clickAt } from '../../support/tui-fixtures.ts';

function hover(): RecordingEvent {
  return {
    kind: 'hover',
    offsetMs: 0,
    pageId: 'page1',
    target: {
      locator: { kind: 'css', selector: '#menu' },
      nth: null,
      framePath: [],
      description: 'Menu',
    },
  };
}

function waitForUrl(): RecordingEvent {
  return {
    kind: 'wait-for-url',
    offsetMs: 0,
    pageId: 'page1',
    url: 'https://example.test/next',
  };
}

function opened(
  pageId: 'page1' | 'page2',
  cause: 'action' | 'user',
): RecordingEvent {
  return {
    kind: 'page-opened',
    offsetMs: 0,
    pageId,
    openerPageId: null,
    cause,
    url: 'https://example.test/',
  };
}

describe('src/shared/domain/step-kinds.ts', () => {
  it('treats observed consequences as follow-ups', () => {
    expect(isFollowUp(waitForUrl())).toBe(true);
    expect(isFollowUp(opened('page2', 'action'))).toBe(true);
    expect(isFollowUp(opened('page1', 'user'))).toBe(true);
    expect(isFollowUp(opened('page2', 'user'))).toBe(false);
    expect(isFollowUp(clickAt(0))).toBe(false);
  });

  it('treats hovers and scrolls as passive', () => {
    expect(isPassive(hover())).toBe(true);
    expect(isPassive(clickAt(0))).toBe(false);
  });

  it('arms a navigation wait only for an acting step', () => {
    expect(armsNavigation(clickAt(0))).toBe(true);
    expect(
      armsNavigation({ kind: 'reload', offsetMs: 0, pageId: 'page1' }),
    ).toBe(true);
    expect(armsNavigation(hover())).toBe(false);
    expect(armsNavigation(waitForUrl())).toBe(false);
    expect(armsNavigation(opened('page2', 'user'))).toBe(false);
  });
});
