import { describe, expect, it } from 'vitest';

import { outlineSteps } from '../../../src/mcp-server/domain/step-outline.ts';
import {
  clickAt,
  repeatUntilVisible,
  visibleIf,
} from '../../support/tui-fixtures.ts';

describe('src/mcp-server/domain/step-outline.ts', () => {
  it('numbers a flat list from zero with no parent', () => {
    expect(outlineSteps([clickAt(0, 'A'), clickAt(1, 'B')])).toStrictEqual([
      { index: 0, depth: 0, parent: null, branch: null },
      { index: 1, depth: 0, parent: null, branch: null },
    ]);
  });

  it('places the steps of an if after it, in run order', () => {
    const outline = outlineSteps([
      visibleIf(0, [clickAt(1, 'T1'), clickAt(2, 'T2')], [clickAt(3, 'E')]),
      clickAt(4, 'After'),
    ]);

    expect(
      outline.map((step) => [step.index, step.depth, step.parent]),
    ).toEqual([
      [0, 0, null],
      [1, 1, 0],
      [2, 1, 0],
      [3, 1, 0],
      [4, 0, null],
    ]);
    expect(outline.map((step) => step.branch)).toStrictEqual([
      null,
      'then',
      'then',
      'else',
      null,
    ]);
  });

  it('nests a repeat inside a branch', () => {
    const repeat = repeatUntilVisible(1, [clickAt(2, 'Inner')]);

    const outline = outlineSteps([visibleIf(0, [repeat], [])]);

    expect(outline).toStrictEqual([
      { index: 0, depth: 0, parent: null, branch: null },
      { index: 1, depth: 1, parent: 0, branch: 'then' },
      { index: 2, depth: 2, parent: 1, branch: 'body' },
    ]);
  });
});
