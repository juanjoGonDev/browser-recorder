import { describe, expect, it } from 'vitest';

import { insertStep, placeEvent } from '../../../src/tui/domain/insert-step.ts';
import type { StepDraft } from '../../../src/tui/domain/edit-steps.ts';
import { clickAt } from '../../support/tui-fixtures.ts';

const EMPTY_DRAFT: StepDraft = {
  events: [],
  durationMs: 0,
  inputs: [],
};

describe('src/tui/domain/insert-step.ts', () => {
  it('refuses positions beyond an empty event tree', () => {
    const event = clickAt(100);

    expect(placeEvent([], 1, event)).toBeNull();
    expect(insertStep(EMPTY_DRAFT, 1, event)).toBeNull();
  });

  it('refuses positions outside a non-empty event tree', () => {
    const draft: StepDraft = {
      ...EMPTY_DRAFT,
      events: [clickAt(0)],
    };

    expect(placeEvent(draft.events, 1, clickAt(100))).toBeNull();
    expect(insertStep(draft, 1, clickAt(100))).toBeNull();
  });
});
