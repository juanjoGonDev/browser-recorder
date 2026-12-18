import { describe, expect, it } from 'vitest';

import type {
  PageId,
  RecordingEvent,
} from '../../../src/shared/domain/recording-event.ts';
import {
  describePageProblem,
  describeSeparation,
  hasOpener,
  pageOrderProblem,
  separatedFollowUp,
  stepsOnPath,
  tabLabel,
} from '../../../src/shared/domain/page-order.ts';
import { clickAt, visibleIf } from '../../support/tui-fixtures.ts';
import { repeatUntil } from '../../support/workflow-steps.ts';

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

function dialog(): RecordingEvent {
  return {
    kind: 'dialog',
    offsetMs: 0,
    pageId: 'page1',
    dialogType: 'alert',
    message: 'Sure?',
    defaultValue: '',
    ordinal: 1,
    action: 'accept',
    promptText: null,
  };
}

function clickOn(pageId: PageId): RecordingEvent {
  return { ...clickAt(0), pageId };
}

describe('src/shared/domain/page-order.ts', () => {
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

  it('keeps a tab open after an if only when it was open before or both branches open it', () => {
    const inBoth = visibleIf(
      0,
      [clickAt(0), opened('page2')],
      [opened('page2')],
    );
    expect(pageOrderProblem([clickAt(0), inBoth, clickOn('page2')])).toBeNull();
    const inOne = visibleIf(0, [clickAt(0), opened('page2'), clickOn('page2')]);
    expect(pageOrderProblem([clickAt(0), inOne, clickOn('page2')])).toEqual({
      index: 5,
      pageId: 'page2',
      kind: 'one-branch',
    });
    expect(
      describePageProblem({ index: 5, pageId: 'page2', kind: 'one-branch' }),
    ).toBe('Step 6 would run on tab 2, which only one branch of an if opens.');
  });

  it('treats a tab as closed after an if when either branch closes it', () => {
    const steps = [
      clickAt(0),
      opened('page2'),
      visibleIf(0, [closed('page2')], [clickOn('page2')]),
      clickOn('page2'),
    ];
    expect(pageOrderProblem(steps)).toEqual({
      index: 5,
      pageId: 'page2',
      kind: 'after-close',
    });
  });

  it('names a tab by its number', () => {
    expect(tabLabel('page1')).toBe('tab 1');
    expect(tabLabel('page12')).toBe('tab 12');
  });
  it('does not take a click in the sibling branch as the opener of a popup', () => {
    const steps = [visibleIf(0, [clickAt(0)], [opened('page2')])];
    expect(pageOrderProblem(steps)).toEqual({
      index: 2,
      pageId: 'page2',
      kind: 'no-opener',
    });
    const sameBranch = [visibleIf(0, [], [clickAt(0), opened('page2')])];
    expect(pageOrderProblem(sameBranch)).toBeNull();
  });

  describe('stepsOnPath', () => {
    const first = clickAt(0, 'First');
    const inThen = clickAt(1, 'Then');
    const inElse = clickAt(2, 'Else');
    const last = clickAt(3, 'Last');
    const host = visibleIf(0, [inThen], [inElse]);
    const steps = stepsOnPath([first, host, last]);
    const before = (at: number) => steps[at]?.before;

    it('numbers the steps in run order, branches included', () => {
      expect(steps.map((step) => step.index)).toEqual([0, 1, 2, 3, 4]);
      expect(steps.map((step) => step.event)).toEqual([
        first,
        host,
        inThen,
        inElse,
        last,
      ]);
    });

    it('keeps the sibling branch off the path of a branch step', () => {
      expect(before(2)).toEqual([first, host]);
      expect(before(3)).toEqual([first, host]);
    });

    it('lets both branches precede a step after the if', () => {
      expect(before(4)).toEqual([first, host, inThen, inElse]);
    });
  });

  describe('separatedFollowUp', () => {
    const open = clickAt(0, 'Open');
    const other = clickAt(1, 'Other');

    it('is null when every follow-up still follows its trigger', () => {
      expect(
        separatedFollowUp([other, open, dialog()], [open, dialog(), other]),
      ).toBeNull();
    });

    it('finds the follow-up that now follows another step', () => {
      expect(
        separatedFollowUp([open, dialog(), other], [open, other, dialog()]),
      ).toBe(2);
    });

    it('finds a follow-up left with no step before it', () => {
      expect(separatedFollowUp([open, dialog()], [dialog(), open])).toBe(0);
    });

    it('ignores a pause change and the if around the trigger', () => {
      const later = { ...open, offsetMs: 900 };
      expect(
        separatedFollowUp([open, dialog()], [visibleIf(0, [later, dialog()])]),
      ).toBeNull();
    });

    it('finds a follow-up that crosses into the other branch of its trigger', () => {
      const before = [visibleIf(0, [open, dialog()], [])];
      const after = [visibleIf(0, [open], [dialog()])];
      expect(separatedFollowUp(before, after)).toBe(2);
      expect(describeSeparation(3)).toBe(
        'Step 4 would no longer follow the step that causes it.',
      );
    });

    function waitOn(pageId: PageId): RecordingEvent {
      return {
        kind: 'wait-for-url',
        offsetMs: 0,
        pageId,
        url: 'https://x.test/',
      };
    }

    it('refuses a trigger moved into a branch its follow-up stays outside of', () => {
      const hover = clickAt(0, 'Hover');
      const click = clickAt(1, 'Click');
      const before = [visibleIf(0, [hover], []), click, opened('page2')];
      const after = [visibleIf(0, [hover, click], []), opened('page2')];
      expect(separatedFollowUp(before, after)).toBe(3);
    });

    it('refuses a trigger moved into an empty branch while its wait stays outside', () => {
      const [a, b] = [clickAt(0, 'A'), clickAt(1, 'B')];
      const before = [a, visibleIf(0, [], []), b, waitOn('page1')];
      const after = [a, visibleIf(0, [b], []), waitOn('page1')];
      expect(separatedFollowUp(before, after)).not.toBeNull();
    });

    it('allows a trigger and its follow-up to move into a branch together', () => {
      const before = [open, opened('page2'), other];
      expect(
        separatedFollowUp(before, [
          visibleIf(0, [open, opened('page2')]),
          other,
        ]),
      ).toBeNull();
    });

    it('follows a wait to the click on its own tab', () => {
      const [first, second] = [clickOn('page1'), clickOn('page2')];
      const wait = waitOn('page1');
      expect(
        separatedFollowUp([first, second, wait], [second, first, wait]),
      ).toBeNull();
    });

    it('tells identical clicks apart by their place', () => {
      const click = clickAt(0, 'Same');
      const later = { ...click, offsetMs: 500 };
      const before = [click, waitOn('page1'), later, waitOn('page1')];
      const after = [click, later, waitOn('page1'), waitOn('page1')];
      expect(separatedFollowUp(before, after)).toBe(3);
    });
  });

  it('numbers and checks the steps of a repeat body in run order', () => {
    const onPage2: RecordingEvent = { ...clickAt(2), pageId: 'page2' };
    const loop = repeatUntil(1, [clickAt(2), onPage2]);
    expect(stepsOnPath([loop, clickAt(3)]).map(({ index }) => index)).toEqual([
      0, 1, 2, 3,
    ]);
    expect(pageOrderProblem([loop])).toEqual({
      index: 2,
      pageId: 'page2',
      kind: 'never-opened',
    });
    expect(pageOrderProblem([clickAt(0), opened('page2'), loop])).toBeNull();
  });
});
