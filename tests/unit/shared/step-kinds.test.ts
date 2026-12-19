import { describe, expect, it } from 'vitest';

import {
  containsCondition,
  flattenSteps,
  type RecordingEvent,
} from '../../../src/shared/domain/recording-event.ts';
import {
  armsNavigation,
  canRepeat,
  isFollowUp,
  isPassive,
} from '../../../src/shared/domain/step-kinds.ts';
import { clickAt, visibleIf } from '../../support/tui-fixtures.ts';
import { pickFirst, repeatUntil } from '../../support/workflow-steps.ts';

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

  it('neither paces nor arms a navigation wait for an if', () => {
    expect(isFollowUp(visibleIf(0, []))).toBe(true);
    expect(armsNavigation(visibleIf(0, []))).toBe(false);
  });

  it('arms a navigation wait for a pick-first, which acts like a click', () => {
    expect(armsNavigation(pickFirst(0))).toBe(true);
    expect(isFollowUp(pickFirst(0))).toBe(false);
  });

  it('neither paces nor arms a navigation wait for a repeat', () => {
    expect(isFollowUp(repeatUntil(0, [clickAt(1)]))).toBe(true);
    expect(armsNavigation(repeatUntil(0, [clickAt(1)]))).toBe(false);
  });
});

// The run-order helpers live with the step model they walk.
describe('src/shared/domain/recording-event.ts', () => {
  it('numbers steps in run order: the if, its then steps, its else steps', () => {
    const [a, b, c, d, e] = [1, 2, 3, 4, 5].map((n) =>
      clickAt(n, `Step ${String(n)}`),
    ) as [
      RecordingEvent,
      RecordingEvent,
      RecordingEvent,
      RecordingEvent,
      RecordingEvent,
    ];
    const inner = visibleIf(3, [c], [d]);
    const outer = visibleIf(1, [b, inner]);
    expect(flattenSteps([a, outer, e])).toEqual([a, outer, b, inner, c, d, e]);
  });

  it('puts a repeat body right after the repeat and keeps a pick-first a leaf', () => {
    const body = [clickAt(2, 'Next'), pickFirst(3)];
    const loop = repeatUntil(1, body);
    const after = clickAt(4, 'After');
    expect(flattenSteps([loop, after])).toEqual([loop, ...body, after]);
  });

  it('finds a repeat and a pick-first as conditions of the version 3 format', () => {
    expect(containsCondition([repeatUntil(1, [clickAt(2)])])).toBe(true);
    expect(containsCondition([clickAt(0), pickFirst(1)])).toBe(true);
  });

  it('finds a condition only when there is one', () => {
    expect(containsCondition([clickAt(0)])).toBe(false);
    expect(containsCondition([clickAt(0), visibleIf(1, [])])).toBe(true);
  });
});

describe('src/shared/domain/step-kinds.ts canRepeat', () => {
  it.each([
    'click',
    'fill',
    'goto',
    'if',
    'pick-first',
    'wait-for-url',
  ] as const)('lets a repeat body hold a %s', (kind) => {
    expect(canRepeat(kind)).toBe(true);
  });

  it.each([
    'page-opened',
    'page-closed',
    'dialog',
    'set-input-files',
    'repeat',
  ] as const)('keeps a %s out of a repeat body', (kind) => {
    expect(canRepeat(kind)).toBe(false);
  });
});
