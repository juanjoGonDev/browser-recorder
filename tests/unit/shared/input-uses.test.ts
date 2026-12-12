import { describe, expect, it } from 'vitest';

import { inputNamesUsed } from '../../../src/shared/domain/input-uses.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { clickAt, visibleIf } from '../../support/tui-fixtures.ts';
import { pickFirst, repeatUntil } from '../../support/workflow-steps.ts';

const FILL: RecordingEvent = {
  kind: 'fill',
  offsetMs: 0,
  pageId: 'page1',
  target: {
    locator: { kind: 'label', text: 'Date' },
    nth: null,
    framePath: [],
    description: 'Date',
  },
  value: { kind: 'input', name: 'from', format: 'dd/MM/yyyy' },
  isSensitive: false,
};

describe('src/shared/domain/input-uses.ts', () => {
  it('finds the input a fill is bound to and the ones a template names', () => {
    expect(inputNamesUsed(FILL)).toEqual(['from']);
    const template = {
      ...FILL,
      value: { kind: 'template', text: '{first} {last|iso} {{x}}' },
    } as RecordingEvent;
    expect(inputNamesUsed(template)).toEqual(['first', 'last']);
    const url: RecordingEvent = {
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url: { kind: 'template', text: 'https://shop.test/?d={from}' },
    };
    expect(inputNamesUsed(url)).toEqual(['from']);
  });

  it('finds the inputs of a condition, a candidate check and a repeat condition', () => {
    expect(inputNamesUsed(pickFirst(0))).toEqual(['from']);
    expect(inputNamesUsed(repeatUntil(0, [clickAt(1)]))).toEqual(['from']);
    const flagged = {
      ...visibleIf(0, []),
      condition: {
        windowMs: 1000,
        predicate: { kind: 'input-is-true', name: 'vip' },
      },
    } as RecordingEvent;
    expect(inputNamesUsed(flagged)).toEqual(['vip']);
  });

  it('leaves a step without inputs empty and does not read into children', () => {
    expect(inputNamesUsed(clickAt(0))).toEqual([]);
    expect(inputNamesUsed(visibleIf(0, [FILL]))).toEqual([]);
    expect(inputNamesUsed(repeatUntil(0, [FILL]))).toEqual(['from']);
  });
});
