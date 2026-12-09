import { describe, expect, it } from 'vitest';

import type {
  PageId,
  RecordingEvent,
} from '../../../src/shared/domain/recording-event.ts';
import {
  describePageProblem,
  hasOpener,
  pageOrderProblem,
  tabLabel,
} from '../../../src/tui/domain/page-order.ts';
import { clickAt } from '../../support/tui-fixtures.ts';

function opened(pageId: PageId): RecordingEvent {
  return {
    kind: 'page-opened',
    offsetMs: 0,
    pageId,
    openerPageId: 'page1',
    cause: 'action',
    url: 'https://shop.test/',
  };
}

function closed(pageId: PageId): RecordingEvent {
  return { kind: 'page-closed', offsetMs: 0, pageId };
}

function clickOn(pageId: PageId): RecordingEvent {
  return { ...clickAt(0), pageId };
}

describe('src/tui/domain/page-order.ts', () => {
  it('accepts tabs used between their opening and closing steps', () => {
    expect(
      pageOrderProblem([
        clickAt(0),
        opened('page2'),
        clickOn('page2'),
        closed('page2'),
        clickAt(0),
      ]),
    ).toBeNull();
  });

  it('needs no opening step for the first tab', () => {
    expect(pageOrderProblem([clickAt(0), clickAt(10)])).toBeNull();
  });

  it('finds a step on a tab before the step that opens it', () => {
    expect(
      pageOrderProblem([clickAt(0), clickOn('page2'), opened('page2')]),
    ).toEqual({ index: 1, pageId: 'page2', kind: 'before-open' });
  });

  it('finds a step on a tab that no step opens', () => {
    expect(pageOrderProblem([clickAt(0), clickOn('page3')])).toEqual({
      index: 1,
      pageId: 'page3',
      kind: 'never-opened',
    });
  });

  it('finds a step after its tab closed, the first tab included', () => {
    expect(
      pageOrderProblem([
        clickAt(0),
        opened('page2'),
        closed('page2'),
        clickOn('page2'),
      ]),
    ).toEqual({ index: 3, pageId: 'page2', kind: 'after-close' });
    expect(pageOrderProblem([closed('page1'), clickAt(0)])).toEqual({
      index: 1,
      pageId: 'page1',
      kind: 'after-close',
    });
  });

  it('needs an action on the opener tab before a tab an action opens', () => {
    const goto: RecordingEvent = {
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url: 'https://shop.test/',
    };
    const problem = { index: 1, pageId: 'page2', kind: 'no-opener' };
    expect(pageOrderProblem([goto, opened('page2'), clickAt(0)])).toEqual(
      problem,
    );
    expect(pageOrderProblem([opened('page2')])).toEqual({
      ...problem,
      index: 0,
    });
    expect(pageOrderProblem([clickAt(0), goto, opened('page2')])).toMatchObject(
      { index: 2, kind: 'no-opener' },
    );
    expect(
      pageOrderProblem([clickAt(0), clickOn('page3'), opened('page2')]),
    ).toMatchObject({ kind: 'never-opened' });
  });

  it('accepts a tab the person opened and one an action opened', () => {
    const byUser: RecordingEvent = {
      ...opened('page2'),
      cause: 'user',
    } as RecordingEvent;
    expect(pageOrderProblem([byUser, clickOn('page2')])).toBeNull();
    expect(
      pageOrderProblem([clickAt(0), opened('page2'), opened('page3')]),
    ).toBeNull();
    expect(hasOpener([clickAt(0), opened('page2')], 1)).toBe(true);
    expect(hasOpener([opened('page2')], 0)).toBe(false);
  });

  it('describes each problem by step number and tab', () => {
    expect(
      describePageProblem({ index: 3, pageId: 'page2', kind: 'before-open' }),
    ).toBe('Step 4 would run on tab 2 before the step that opens it.');
    expect(
      describePageProblem({ index: 0, pageId: 'page3', kind: 'never-opened' }),
    ).toBe('Step 1 would run on tab 3, which no step opens.');
    expect(
      describePageProblem({ index: 8, pageId: 'page1', kind: 'after-close' }),
    ).toBe('Step 9 would run on tab 1 after the step that closes it.');
    expect(
      describePageProblem({ index: 2, pageId: 'page2', kind: 'no-opener' }),
    ).toBe(
      'Step 3 would wait for tab 2 to open with no earlier action to open it.',
    );
  });

  it('names a tab by its number', () => {
    expect(tabLabel('page1')).toBe('tab 1');
    expect(tabLabel('page12')).toBe('tab 12');
  });
});
