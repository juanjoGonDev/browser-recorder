import { describe, expect, it } from 'vitest';

import {
  flattenSteps,
  type RecordingEvent,
} from '../../../src/shared/domain/recording-event.ts';
import { navigationEffects } from '../../../src/tui/domain/step-navigation.ts';
import { cellWidth } from '../../../src/tui/render/layout.ts';
import {
  planStepColumns,
  stepDetail,
  stepRow,
  type StepMarker,
} from '../../../src/tui/render/screens/editor-rows.ts';
import { plainContext } from '../../support/render-context.ts';
import {
  clickAt,
  passwordFill,
  visibleIf,
} from '../../support/tui-fixtures.ts';

const GOTO: RecordingEvent = {
  kind: 'goto',
  offsetMs: 0,
  pageId: 'page1',
  url: 'https://shop.test/',
};
const WAIT: RecordingEvent = {
  kind: 'wait-for-url',
  offsetMs: 2500,
  pageId: 'page1',
  url: 'https://shop.test/cart',
};
const STEPS: readonly RecordingEvent[] = [
  GOTO,
  clickAt(1204, 'Add to cart'),
  WAIT,
  { ...passwordFill(3000, 'hunter2'), pageId: 'page2' },
];

function row(index: number, width = 76, marker: StepMarker = 'none'): string {
  const context = plainContext({ width });
  return stepRow({
    events: STEPS,
    effects: navigationEffects(STEPS),
    index,
    marker,
    plan: planStepColumns(width, STEPS.length),
    context,
  });
}

describe('src/tui/render/screens/editor-rows.ts', () => {
  it('shows number, offset, kind, tab, navigation and summary', () => {
    expect(row(1)).toBe(
      `  2 +00:01.204 click         tab 1  navigates  Add to cart${' '.repeat(18)}`,
    );
  });

  it('names the step a wait-for-url waits for', () => {
    expect(row(2)).toContain('after #2');
    expect(row(0)).toContain('loads');
  });

  it('reports a wait-for-url that nothing triggers', () => {
    const events = [WAIT];
    const text = stepRow({
      events,
      effects: navigationEffects(events),
      index: 0,
      marker: 'none',
      plan: planStepColumns(76, 1),
      context: plainContext(),
    });
    expect(text).toContain('no trigger');
  });

  it('warns about a popup no earlier action opens', () => {
    const events: RecordingEvent[] = [
      GOTO,
      {
        kind: 'page-opened',
        offsetMs: 900,
        pageId: 'page2',
        openerPageId: 'page1',
        cause: 'action',
        url: 'https://shop.test/chat',
      },
    ];
    const effects = navigationEffects(events);
    const text = stepRow({
      events,
      effects,
      index: 1,
      marker: 'none',
      plan: planStepColumns(76, 2),
      context: plainContext(),
    });
    expect(text).toContain('no opener');
    expect(stepDetail(events, effects, 1)).toContain(
      'waits for tab 2 to open, but no earlier action opens it',
    );
    expect(
      stepDetail(
        [clickAt(0), events[1]],
        navigationEffects([clickAt(0), events[1]]),
        1,
      ),
    ).toContain('opens tab 2');
  });

  it('masks a password and shows its tab without the page tag', () => {
    const text = row(3);
    expect(text).not.toContain('hunter2');
    expect(text).toContain('Password = ••••••••');
    expect(text).toContain('tab 2');
    expect(text).not.toContain('[page2]');
  });

  it('marks the selected and the grabbed step', () => {
    expect(row(1, 76, 'selected').startsWith('❯')).toBe(true);
    expect(row(1, 76, 'grabbed').startsWith('↕')).toBe(true);
  });

  it('drops the offset first and the tab second when narrow', () => {
    expect(planStepColumns(76, 4)).toMatchObject({
      hasOffset: true,
      hasTab: true,
    });
    expect(planStepColumns(52, 4)).toMatchObject({
      hasOffset: false,
      hasTab: true,
    });
    expect(planStepColumns(36, 4)).toMatchObject({
      hasOffset: false,
      hasTab: false,
    });
    expect(row(1, 52)).not.toContain('+00:01.204');
    expect(row(1, 36)).not.toContain('tab 1');
  });

  it('is exactly as wide as the frame at any width', () => {
    for (const width of [20, 36, 52, 76, 196]) {
      for (const index of [0, 1, 2, 3]) {
        expect(cellWidth(row(index, width))).toBe(width);
      }
    }
  });

  it('describes the selected step in words', () => {
    const effects = navigationEffects(STEPS);
    expect(stepDetail(STEPS, effects, 1)).toBe(
      'Step 2 · tab 1 · at +00:01.204 · 1.204 s after step 1 · step 3 waits for its navigation',
    );
    expect(stepDetail(STEPS, effects, 0)).toBe(
      'Step 1 · tab 1 · at +00:00.000 · 0 s from the start · loads its URL',
    );
    expect(stepDetail(STEPS, effects, 2)).toContain(
      'waits for the navigation of step 2',
    );
    expect(stepDetail([WAIT], navigationEffects([WAIT]), 0)).toContain(
      'waits for a navigation no earlier step on its tab causes',
    );
  });

  it('summarizes an if by its condition and window', () => {
    const steps = [visibleIf(0, [])];
    const text = stepRow({
      events: steps,
      effects: navigationEffects(steps),
      index: 0,
      marker: 'none',
      plan: planStepColumns(96, 1),
      context: plainContext({ width: 96 }),
    });
    expect(text).toContain('if  ');
    expect(text).toContain('button "Accept" is visible within 5 s');
  });

  describe('steps in branches', () => {
    const tree = [
      clickAt(1000, 'First'),
      visibleIf(2000, [clickAt(2500, 'Accept')], [clickAt(2600, 'Decline')]),
      clickAt(4000, 'Last'),
    ];

    function branchRow(index: number): string {
      return stepRow({
        events: tree,
        effects: navigationEffects(flattenSteps(tree)),
        index,
        marker: 'none',
        plan: planStepColumns(96, 5),
        context: plainContext({ width: 96 }),
      });
    }

    it('indents the steps of a branch and marks where else starts', () => {
      const column = branchRow(0).indexOf('First');
      expect(branchRow(2).indexOf('Accept')).toBe(column + 2);
      expect(branchRow(2)).not.toContain('else');
      expect(branchRow(3).indexOf('else Decline')).toBe(column + 2);
      expect(branchRow(4).indexOf('Last')).toBe(column);
    });

    it('counts a pause from the if inside a branch and from the branches after it', () => {
      const effects = navigationEffects(flattenSteps(tree));
      expect(stepDetail(tree, effects, 3)).toContain('0.6 s after step 2');
      expect(stepDetail(tree, effects, 4)).toContain(
        '1.4 s after the branches of step 2',
      );
    });
  });
});
