import { describe, expect, it } from 'vitest';

import { parseEventsStrict } from '../../../src/script-library/domain/parse-events-strict.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { targetProblem } from '../../../src/script-library/domain/strict-targets.ts';

const TARGET = {
  locator: { kind: 'label', text: 'Email' },
  nth: null,
  framePath: [],
  description: 'Email',
};
const COND = { kind: 'exists', target: TARGET };
const base = { offsetMs: 0, pageId: 'page1' };

/** One valid step of every kind, as the recorder or editor writes it. */
const VALID: Readonly<Record<string, object>> = {
  goto: { url: 'https://example.com/' },
  'wait-for-url': { url: 'https://example.com/a' },
  reload: {},
  'go-back': {},
  'go-forward': {},
  'page-closed': {},
  click: { target: TARGET, button: 'left', modifiers: ['Shift'] },
  dblclick: { target: TARGET, modifiers: [] },
  hover: { target: TARGET },
  check: { target: TARGET, checked: true },
  fill: { target: TARGET, value: 'x', isSensitive: false },
  'select-option': { target: TARGET, values: ['a'] },
  press: { target: null, key: 'Enter' },
  scroll: { target: null, x: 0, y: 10 },
  'drag-and-drop': { source: TARGET, target: TARGET },
  'set-input-files': { fileNames: ['a.txt'] },
  dialog: {
    dialogType: 'alert',
    message: 'm',
    defaultValue: '',
    ordinal: 1,
    action: 'accept',
    promptText: null,
  },
  'page-opened': { openerPageId: null, cause: 'user', url: 'about:blank' },
  if: { condition: COND, then: [], else: [] },
  'pick-first': {
    target: TARGET,
    where: {},
    action: { kind: 'click' },
    windowMs: 0,
    maxCandidates: 1,
    ifNone: 'fail',
  },
  repeat: { until: COND, maxIterations: 3, ifExhausted: 'fail', body: [] },
};

const step = (kind: string, over: object = {}) => ({
  kind,
  ...base,
  ...VALID[kind],
  ...over,
});

describe('src/script-library/domain/parse-events-strict.ts', () => {
  it.each(Object.keys(VALID))('accepts a valid %s step', (kind) => {
    const events =
      kind === 'page-opened' ? [step(kind, { pageId: 'page2' })] : [step(kind)];
    expect(parseEventsStrict(events)).toStrictEqual([]);
  });

  it('accepts the optional retry guard on a repeat', () => {
    expect(
      parseEventsStrict([
        step('repeat', { retryWhen: { predicate: COND, windowMs: 0 } }),
      ]),
    ).toStrictEqual([]);
  });

  it('accepts the golden recording the recorder wrote', () => {
    expect(parseEventsStrict(BASIC_RECORDING.events)).toStrictEqual([]);
  });

  it.each(Object.keys(VALID))('refuses an unknown key in a %s step', (kind) => {
    expect(parseEventsStrict([step(kind, { script: 'x' })])).toStrictEqual([
      {
        path: 'events[0].script',
        message: `is not a known field of a ${kind} step`,
      },
    ]);
  });

  it.each(
    Object.keys(VALID).filter((kind) => Object.keys(VALID[kind]).length > 0),
  )('refuses a %s step without its first own key', (kind) => {
    const key = Object.keys(VALID[kind])[0];
    const rest = Object.fromEntries(
      Object.entries(step(kind)).filter(([name]) => name !== key),
    );
    expect(parseEventsStrict([rest])).toStrictEqual([
      { path: `events[0].${key}`, message: 'is required' },
    ]);
  });

  it.each([
    [{ offsetMs: -1 }, 'events[0].offsetMs'],
    [{ offsetMs: 1.5 }, 'events[0].offsetMs'],
    [{ pageId: 'tab' }, 'events[0].pageId'],
    [{ pageId: 'page2' }, 'events[0].pageId'],
    [{ kind: 'run-script' }, 'events[0].kind'],
  ])('refuses %j at %s', (over, path) => {
    expect(parseEventsStrict([step('reload', over)])[0]?.path).toBe(path);
  });

  it('accepts a page opened by an earlier step', () => {
    const events = [
      step('page-opened', {
        pageId: 'page2',
        openerPageId: 'page1',
        cause: 'action',
      }),
      step('reload', { pageId: 'page2' }),
    ];
    expect(parseEventsStrict(events)).toStrictEqual([]);
  });

  it.each([
    ['goto', { url: 'javascript:alert(1)' }, 'events[0].url'],
    ['goto', { url: 'file:///etc/passwd' }, 'events[0].url'],
    ['wait-for-url', { url: 'ftp://x' }, 'events[0].url'],
    [
      'page-opened',
      { pageId: 'page2', url: 'data:text/html,x' },
      'events[0].url',
    ],
    ['click', { button: 'back' }, 'events[0].button'],
    ['click', { modifiers: ['Hyper'] }, 'events[0].modifiers'],
    ['check', { checked: 'yes' }, 'events[0].checked'],
    ['fill', { isSensitive: 1 }, 'events[0].isSensitive'],
    ['fill', { value: 'x'.repeat(2001) }, 'events[0].value'],
    ['press', { key: '' }, 'events[0].key'],
    ['scroll', { x: Infinity }, 'events[0].x'],
    ['dialog', { action: 'ignore' }, 'events[0].action'],
    ['dialog', { ordinal: 0 }, 'events[0].ordinal'],
    ['dialog', { ordinal: 1.5 }, 'events[0].ordinal'],
    ['dialog', { defaultValue: null }, 'events[0].defaultValue'],
    ['select-option', { values: [1] }, 'events[0].values'],
    ['click', { target: { ...TARGET, nth: -2 } }, 'events[0].target.nth'],
    ['pick-first', { ifNone: 'stop' }, 'events[0].ifNone'],
    ['repeat', { body: 'x' }, 'events[0].body'],
    ['if', { then: null }, 'events[0].then'],
  ])('refuses a bad %s step: %j', (kind, over, path) => {
    const problems = parseEventsStrict([step(kind, over)]);
    expect(problems).toHaveLength(1);
    expect(problems[0]?.path).toBe(path);
  });

  it('allows a dialog with no answer', () => {
    expect(parseEventsStrict([step('dialog', { action: null })])).toStrictEqual(
      [],
    );
  });

  it('requires the ordinal and default value of a dialog', () => {
    const dialog = step('dialog');
    Reflect.deleteProperty(dialog, 'ordinal');
    const [found] = parseEventsStrict([dialog]);
    expect(found.path).toBe('events[0].ordinal');
  });

  it('names javascript URLs as unsafe', () => {
    const [found] = parseEventsStrict([
      step('goto', { url: 'javascript:alert(1)' }),
    ]);
    expect(found.message).toMatch(/only http and https/u);
  });

  it('leaves a value source in a goto to the loader', () => {
    const source = { kind: 'input', name: 'site' };
    expect(parseEventsStrict([step('goto', { url: source })])).toStrictEqual(
      [],
    );
  });

  it('checks the steps inside branches with their own paths', () => {
    const events = [
      step('repeat', { body: [step('click', { button: 'x' })] }),
      step('if', { then: [], else: [step('reload', { pageId: 'page9' })] }),
    ];
    expect(parseEventsStrict(events).map((found) => found.path)).toStrictEqual([
      'events[0].body[0].button',
      'events[1].else[0].pageId',
    ]);
  });

  it('reports one problem per step and both steps when two are wrong', () => {
    const events = [
      step('reload', { offsetMs: -1, script: 'x' }),
      step('click', { button: 'x' }),
    ];
    expect(parseEventsStrict(events)).toHaveLength(2);
  });

  it('stops at 20 problems', () => {
    const events = Array.from({ length: 30 }, () =>
      step('reload', { script: 1 }),
    );
    expect(parseEventsStrict(events)).toHaveLength(20);
  });

  it('refuses a step that is not an object and events that are not a list', () => {
    expect(parseEventsStrict(['x'])[0]?.path).toBe('events[0]');
    expect(parseEventsStrict({})).toStrictEqual([
      { path: 'events', message: 'must be a list of steps' },
    ]);
  });

  it('ignores the index hint', () => {
    expect(parseEventsStrict([step('reload', { index: 7 })])).toStrictEqual([]);
  });
});

const LABEL = { kind: 'label', text: 'Email' };
const target = (over: object = {}, locator: unknown = LABEL) => ({
  locator,
  nth: null,
  framePath: [],
  description: 'Email',
  ...over,
});

describe('src/script-library/domain/strict-targets.ts', () => {
  it('accepts a target of every locator kind', () => {
    const locators = [
      { kind: 'test-id', testId: 'x' },
      { kind: 'role', role: 'button', name: 'Save' },
      { kind: 'placeholder', text: 'p' },
      { kind: 'text', text: 't' },
      { kind: 'css', selector: 'a > b' },
      LABEL,
    ];
    for (const locator of locators) {
      expect(targetProblem(target({}, locator), 't')).toBeNull();
    }
  });

  it.each([
    [target({ extra: 1 }), 't.extra', /not a known field of a target/u],
    [target({ nth: -1 }), 't.nth', /whole number/u],
    [target({ nth: 1.5 }), 't.nth', /whole number/u],
    [target({ framePath: [1] }), 't.framePath', /selectors/u],
    [target({ description: 3 }), 't.description', /text/u],
    [target({}, { kind: 'label', text: '' }), 't.locator.text', /non-empty/u],
    [target({}, { kind: 'xpath', text: 'a' }), 't.locator.kind', /one of/u],
    [
      target({}, { kind: 'css', selector: 'a', text: 'b' }),
      't.locator.text',
      /css locator/u,
    ],
    [
      target({}, { kind: 'role', role: 'button' }),
      't.locator.name',
      /required/u,
    ],
    [target({}, 'a'), 't.locator', /object/u],
    ['a', 't', /object/u],
  ])('refuses %j at %s', (value, path, message) => {
    const found = targetProblem(value, 't');
    expect(found?.path).toBe(path);
    expect(found?.message).toMatch(message);
  });

  it('refuses a target without its framePath', () => {
    const rest = Object.fromEntries(
      Object.entries(target()).filter(([name]) => name !== 'framePath'),
    );
    expect(targetProblem(rest, 't')).toStrictEqual({
      path: 't.framePath',
      message: 'is required',
    });
  });
});
