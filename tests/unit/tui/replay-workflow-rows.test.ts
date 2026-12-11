import { describe, expect, it } from 'vitest';

import { flattenSteps } from '../../../src/shared/domain/recording-event.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import type { ReplayView } from '../../../src/tui/domain/app-views.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { renderApp } from '../../../src/tui/render/render-app.ts';
import { BRAVE_CHOICE } from '../../support/browser-fixtures.ts';
import { clickAt } from '../../support/tui-fixtures.ts';
import { pickFirst, repeatUntil } from '../../support/workflow-steps.ts';

const SIZE = { columns: 100, rows: 24 };
// The replay screen holds the steps in run order: the repeat, its body, the pick.
const EVENTS = flattenSteps([
  clickAt(0, 'Open'),
  repeatUntil(100, [clickAt(200, 'Next month')], { maxIterations: 12 }),
  pickFirst(300),
]);

function frameOf(
  view: Partial<ReplayView> & Pick<ReplayView, 'steps'>,
): string {
  const state: AppState = {
    ...initialState(),
    nowMs: 900,
    screen: {
      kind: 'replay',
      browser: BRAVE_CHOICE,
      warnings: [],
      name: 'Book',
      events: EVENTS,
      startedAtMs: 0,
      timing: RECORDED_TIMING,
      view: {
        status: 'running',
        errorMessage: null,
        warnings: [],
        runDirectory: null,
        ...view,
      },
    },
  };
  return renderApp(state, SIZE, false).join('\n');
}

describe('src/tui/render/screens/replay-screen.ts loops and picks', () => {
  it('shows the iteration a repeat is in against its bound', () => {
    const frame = frameOf({
      steps: [
        { index: 0, status: 'done', driftMs: 0 },
        { index: 1, status: 'running', driftMs: null, iteration: 3 },
        { index: 2, status: 'done', driftMs: 0 },
        { index: 3, status: 'pending', driftMs: null },
      ],
    });
    expect(frame).toContain('repeat 3/12');
  });

  it('shows the position a pick chose among the candidates it read', () => {
    const frame = frameOf({
      steps: [
        { index: 0, status: 'done', driftMs: 0 },
        { index: 1, status: 'done', driftMs: 0, iteration: 2 },
        { index: 2, status: 'done', driftMs: 0 },
        {
          index: 3,
          status: 'done',
          driftMs: 0,
          pick: { position: 2, scanned: 31 },
        },
      ],
    });
    expect(frame).toContain('repeat 2/12');
    expect(frame).toContain('picked 2 of 31');
  });

  it('says which step found nothing and why when the run fails that way', () => {
    const frame = frameOf({
      status: 'failed',
      errorMessage: 'Repeated 12 times and the condition never held',
      notFound: { step: 1, reason: 'exhausted' },
      steps: [
        { index: 0, status: 'done', driftMs: 0 },
        { index: 1, status: 'running', driftMs: null, iteration: 12 },
        { index: 2, status: 'done', driftMs: 0 },
        { index: 3, status: 'pending', driftMs: null },
      ],
    });
    expect(frame).toContain(
      'Step 2 (repeat): repeated 12 times and the condition never held',
    );
  });

  it('says so when no candidate matched', () => {
    const frame = frameOf({
      status: 'failed',
      errorMessage: 'No candidate matched the check',
      notFound: { step: 3, reason: 'none-found' },
      steps: [{ index: 3, status: 'running', driftMs: null }],
    });
    expect(frame).toContain(
      'Step 4 (pick-first): none of the candidates matched',
    );
  });
});
