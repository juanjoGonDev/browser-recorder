import { describe, expect, it } from 'vitest';

import { parseRecording } from '../../../src/script-library/domain/parse-recording.ts';
import { MAX_BRANCH_DEPTH } from '../../../src/shared/domain/condition.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { clickAt, visibleIf } from '../../support/tui-fixtures.ts';
import {
  SLOTS,
  SLOT_ON_OR_AFTER_FROM,
  pickFirst,
  repeatUntil,
  slotCondition,
} from '../../support/workflow-steps.ts';

const FROM = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};
const GOTO: RecordingEvent = {
  kind: 'goto',
  offsetMs: 0,
  pageId: 'page1',
  url: 'https://x.test/',
};

type Raw = Record<string, unknown>;

function fileWith(events: readonly unknown[], inputs: unknown = [FROM]): Raw {
  const base = JSON.parse(JSON.stringify(BASIC_RECORDING)) as Raw;
  return { ...base, schemaVersion: 3, inputs, events };
}

function raw(event: unknown): Raw {
  return JSON.parse(JSON.stringify(event)) as Raw;
}

function parseSteps(...events: readonly unknown[]) {
  return parseRecording(fileWith([GOTO, ...events]));
}

function without(event: unknown, ...fields: string[]): Raw {
  const copy = raw(event);
  for (const field of fields) Reflect.deleteProperty(copy, field);
  return copy;
}

describe('src/script-library/domain/parse-workflow-steps.ts', () => {
  it('reads a repeat with a pick-first as a version 3 recording', () => {
    const events = [
      GOTO,
      repeatUntil(1, [clickAt(2, 'Next month')]),
      pickFirst(3),
    ];
    const recording = parseRecording(fileWith(events));
    expect(recording.events).toEqual(events);
    expect(recording.schemaVersion).toBe(3);
  });

  it('refuses a repeat whose optional retry condition is invalid', () => {
    const step = {
      ...raw(repeatUntil(1, [clickAt(2)])),
      retryWhen: { windowMs: 0, predicate: { kind: 'unknown' } },
    };

    expect(() => parseSteps(step)).toThrow(/events\[1\]\.retryWhen/u);
  });

  it('writes a pick-first without inputs as version 3 too', () => {
    const where = { kind: 'element', state: 'visible' } as const;
    const file = fileWith([GOTO, pickFirst(1, { where })], []);
    expect(parseRecording(file).schemaVersion).toBe(3);
  });

  it('fills the documented defaults of an omitted limit', () => {
    const pick = parseSteps(
      without(pickFirst(1), 'windowMs', 'maxCandidates', 'ifNone'),
    ).events[1];
    expect(pick).toMatchObject({
      windowMs: 5000,
      maxCandidates: 100,
      ifNone: 'fail',
    });
    const loop = parseSteps(
      without(repeatUntil(1, [clickAt(2)]), 'maxIterations', 'ifExhausted'),
    ).events[1];
    expect(loop).toMatchObject({ maxIterations: 12, ifExhausted: 'fail' });
  });

  it('reads a some predicate inside an if, with its default cap', () => {
    const some = {
      kind: 'some',
      target: SLOTS,
      where: SLOT_ON_OR_AFTER_FROM,
    };
    const step = {
      ...raw(visibleIf(1, [clickAt(2)])),
      condition: { windowMs: 0, predicate: some },
    };
    const read = parseSteps(step).events[1];
    expect(read).toMatchObject({
      condition: { predicate: { kind: 'some', maxCandidates: 100 } },
    });
  });

  it.each([
    [
      'a target that is not every match',
      { target: { ...SLOTS, nth: 1 } },
      /events\[1\]\.target\.nth/,
    ],
    [
      'no candidates at all',
      { maxCandidates: 0 },
      /events\[1\]\.maxCandidates/,
    ],
    [
      'too many candidates',
      { maxCandidates: 501 },
      /events\[1\]\.maxCandidates/,
    ],
    ['a fractional cap', { maxCandidates: 1.5 }, /events\[1\]\.maxCandidates/],
    ['a window over a minute', { windowMs: 60_001 }, /events\[1\]\.windowMs/],
    ['an unknown outcome for none', { ifNone: 'ask' }, /events\[1\]\.ifNone/],
    [
      'an unknown action',
      { action: { kind: 'hover' } },
      /events\[1\]\.action\.kind/,
    ],
    [
      'a fill without a value',
      { action: { kind: 'fill' } },
      /events\[1\]\.action\.value/,
    ],
    [
      'a url check',
      { where: { kind: 'url', operator: 'contains' } },
      /events\[1\]\.where\.kind/,
    ],
    ['a count check', { where: { kind: 'count' } }, /events\[1\]\.where\.kind/],
    [
      'an input check',
      { where: { kind: 'input-is-true', name: 'from' } },
      /events\[1\]\.where\.kind/,
    ],
    ['a nested some', { where: { kind: 'some' } }, /events\[1\]\.where\.kind/],
    [
      'a check that reads an undeclared input',
      {
        where: {
          kind: 'date',
          source: { kind: 'text' },
          formats: ['iso'],
          range: { kind: 'on', date: { kind: 'input', name: 'later' } },
        },
      },
      /events\[1\]\.where\.range\.date\.name.*declared input/,
    ],
    [
      'a text check with a pattern that backtracks',
      {
        where: {
          kind: 'text',
          source: { kind: 'text' },
          operator: 'matches',
          value: { kind: 'literal', text: '(a+)+' },
          isCaseSensitive: true,
        },
      },
      /events\[1\]\.where\.value\.text/,
    ],
  ])('refuses a pick-first with %s', (_name, patch, message) => {
    const step = { ...raw(pickFirst(1)), ...patch };
    expect(() => parseSteps(step)).toThrow(message);
  });

  it('refuses a check nested deeper than a predicate may', () => {
    let where: unknown = { kind: 'element', state: 'visible' };
    for (let level = 0; level < 5; level += 1)
      where = { kind: 'not', predicate: where };
    expect(() => parseSteps({ ...raw(pickFirst(1)), where })).toThrow(
      /events\[1\]\.where/,
    );
  });

  it('refuses a group of checks over the group limit', () => {
    const predicates = Array.from({ length: 9 }, () => ({
      kind: 'element',
      state: 'visible',
    }));
    expect(() =>
      parseSteps({ ...raw(pickFirst(1)), where: { kind: 'all', predicates } }),
    ).toThrow(/events\[1\]\.where\.predicates/);
  });

  it('accepts a pick-first that fills an input, and checks the input exists', () => {
    const action = { kind: 'fill', value: { kind: 'input', name: 'who' } };
    expect(() => parseSteps({ ...raw(pickFirst(1)), action })).toThrow(
      /events\[1\]\.action\.value\.name.*declared input/,
    );
    const who = { name: 'who', type: 'string', isRequired: true };
    const file = fileWith(
      [GOTO, { ...raw(pickFirst(1)), action }],
      [FROM, who],
    );
    expect(parseRecording(file).events[1]).toMatchObject({ action });
  });

  it.each([
    ['no iterations', { maxIterations: 0 }, /events\[1\]\.maxIterations/],
    [
      'over a hundred iterations',
      { maxIterations: 101 },
      /events\[1\]\.maxIterations/,
    ],
    [
      'an unknown exhaustion',
      { ifExhausted: 'stop' },
      /events\[1\]\.ifExhausted/,
    ],
    ['an empty body', { body: [] }, /events\[1\]\.body/],
    ['a body that is not a list', { body: 'x' }, /events\[1\]\.body/],
    [
      'a window that is not a number',
      { until: { predicate: slotCondition().predicate, windowMs: 'x' } },
      /events\[1\]\.until\.windowMs/,
    ],
  ])('refuses a repeat with %s', (_name, patch, message) => {
    const step = { ...raw(repeatUntil(1, [clickAt(2)])), ...patch };
    expect(() => parseSteps(step)).toThrow(message);
  });

  it('refuses a repeat whose iterations would wait over ten minutes', () => {
    const step = repeatUntil(1, [clickAt(2)], {
      maxIterations: 100,
      until: slotCondition(10_000),
    });
    expect(() => parseSteps(step)).toThrow(/events\[1\].*600000/);
    expect(
      parseSteps(
        repeatUntil(1, [clickAt(2)], {
          maxIterations: 59,
          until: slotCondition(10_000),
        }),
      ).events,
    ).toHaveLength(2);
    // The until check also runs once after the last iteration: (60 + 1) windows.
    expect(() =>
      parseSteps(
        repeatUntil(1, [clickAt(2)], {
          maxIterations: 60,
          until: slotCondition(10_000),
        }),
      ),
    ).toThrow(/events\[1\].*600000/);
  });

  it('counts the body in run order against fifty steps', () => {
    const fifty = Array.from({ length: 50 }, (_unused, n) => clickAt(n + 2));
    expect(parseSteps(repeatUntil(1, fifty)).events).toHaveLength(2);
    const nested = [visibleIf(2, [clickAt(3)]), ...fifty.slice(0, 49)];
    expect(() => parseSteps(repeatUntil(1, nested))).toThrow(
      /events\[1\]\.body/,
    );
  });

  it.each([
    ['a repeat', repeatUntil(2, [clickAt(3)])],
    ['an if holding a repeat', visibleIf(2, [repeatUntil(3, [clickAt(4)])])],
  ])('refuses %s inside a repeat', (_name, inner) => {
    expect(() => parseSteps(repeatUntil(1, [inner]))).toThrow(
      /events\[1\]\.body/,
    );
  });

  it.each([
    [
      'a tab opening',
      {
        kind: 'page-opened',
        offsetMs: 3,
        pageId: 'page2',
        openerPageId: 'page1',
        cause: 'action',
        url: 'https://x.test/',
      },
    ],
    ['a tab closing', { kind: 'page-closed', offsetMs: 3, pageId: 'page1' }],
    [
      'a dialog',
      {
        kind: 'dialog',
        offsetMs: 3,
        pageId: 'page1',
        dialogType: 'alert',
        message: 'm',
        action: 'accept',
        promptText: null,
      },
    ],
    [
      'a file choice',
      {
        kind: 'set-input-files',
        offsetMs: 3,
        pageId: 'page1',
        fileNames: ['a'],
      },
    ],
  ])('refuses %s in a repeat body', (_name, forbidden) => {
    expect(() =>
      parseSteps(repeatUntil(1, [clickAt(2), forbidden as RecordingEvent])),
    ).toThrow(
      /events\[1\]\.body.*(page-opened|page-closed|dialog|set-input-files)/,
    );
  });

  it('allows an if and a pick-first in a repeat body', () => {
    const body = [visibleIf(2, [clickAt(3)]), pickFirst(4)];
    expect(parseSteps(repeatUntil(1, body)).events).toHaveLength(2);
  });

  it('shares the nesting depth of if and repeat', () => {
    let step: RecordingEvent = clickAt(9);
    for (let level = 0; level < MAX_BRANCH_DEPTH - 1; level += 1) {
      step = visibleIf(8 - level, [step]);
    }
    expect(parseSteps(repeatUntil(1, [step])).events).toHaveLength(2);
    const tooDeep = visibleIf(2, [step]);
    expect(() => parseSteps(repeatUntil(1, [tooDeep]))).toThrow(
      /events\[1\]\.body/,
    );
  });

  it('reports the step inside a body by its path', () => {
    const bad = { ...raw(pickFirst(2)), maxCandidates: 0 };
    expect(() =>
      parseSteps({ ...raw(repeatUntil(1, [clickAt(1)])), body: [bad] }),
    ).toThrow(/events\[1\]\.body\[0\]\.maxCandidates/);
  });
});
