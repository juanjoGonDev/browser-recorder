import { describe, expect, it } from 'vitest';

import type { Predicate } from '../../../src/shared/domain/condition.ts';
import {
  describeCondition,
  describeStep,
} from '../../../src/shared/domain/describe-step.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';

const SAVE: Target = {
  locator: { kind: 'role', role: 'button', name: 'Save' },
  nth: null,
  framePath: [],
  description: 'Save button',
};
const EMAIL: Target = { ...SAVE, description: 'Email' };
const BASE = { offsetMs: 0, pageId: 'page1' } as const;

describe('src/shared/domain/describe-step.ts', () => {
  it.each([
    [
      { ...BASE, kind: 'click', target: SAVE, button: 'left', modifiers: [] },
      { kind: 'click', target: 'Save button' },
    ],
    [
      { ...BASE, kind: 'hover', target: EMAIL },
      { kind: 'hover', target: 'Email' },
    ],
    [
      {
        ...BASE,
        kind: 'goto',
        url: 'https://example.com/a/b?token=secret#frag',
      },
      { kind: 'goto', target: 'https://example.com/a/b' },
    ],
    [
      { ...BASE, kind: 'press', target: null, key: 'Enter' },
      { kind: 'press', target: 'Enter' },
    ],
    [
      { ...BASE, kind: 'press', target: EMAIL, key: 'Tab' },
      { kind: 'press', target: 'Tab in Email' },
    ],
    [
      { ...BASE, kind: 'scroll', target: null, x: 0, y: 640 },
      { kind: 'scroll', target: 'x 0, y 640' },
    ],
    [
      { ...BASE, kind: 'drag-and-drop', source: SAVE, target: EMAIL },
      { kind: 'drag-and-drop', target: 'Save button → Email' },
    ],
    [
      { ...BASE, kind: 'reload' },
      { kind: 'reload', target: '' },
    ],
    [
      { ...BASE, kind: 'dblclick', target: SAVE, modifiers: [] },
      { kind: 'dblclick', target: 'Save button' },
    ],
    [
      { ...BASE, kind: 'check', target: SAVE, checked: true },
      { kind: 'check', target: 'Save button' },
    ],
    [
      { ...BASE, kind: 'wait-for-url', url: 'https://example.com/done?x=1' },
      { kind: 'wait-for-url', target: 'https://example.com/done' },
    ],
    [
      { ...BASE, kind: 'go-back' },
      { kind: 'go-back', target: '' },
    ],
    [
      { ...BASE, kind: 'go-forward' },
      { kind: 'go-forward', target: '' },
    ],
    [
      { ...BASE, kind: 'page-closed' },
      { kind: 'page-closed', target: '' },
    ],
    [
      {
        ...BASE,
        pageId: 'page2',
        kind: 'page-opened',
        openerPageId: 'page1',
        cause: 'action',
        url: 'https://example.com/b?x=1',
      },
      { kind: 'page-opened', target: '[page2] https://example.com/b' },
    ],
    [
      { ...BASE, kind: 'set-input-files', fileNames: ['a.txt', 'b.txt'] },
      { kind: 'set-input-files', target: '2 files' },
    ],
    [
      { ...BASE, kind: 'set-input-files', fileNames: ['a.txt'] },
      { kind: 'set-input-files', target: '1 file' },
    ],
  ] as const)('describes %j', (event, expected) => {
    expect(describeStep(event as unknown as RecordingEvent)).toStrictEqual(
      expected,
    );
  });

  it('never prints a typed value, even a sensitive one', () => {
    const fill = describeStep({
      ...BASE,
      kind: 'fill',
      target: EMAIL,
      value: 'hunter2',
      isSensitive: true,
    });
    const select = describeStep({
      ...BASE,
      kind: 'select-option',
      target: EMAIL,
      values: ['hunter2'],
    });
    const dialog = describeStep({
      ...BASE,
      kind: 'dialog',
      dialogType: 'prompt',
      message: 'Name?',
      defaultValue: '',
      ordinal: 1,
      action: 'accept',
      promptText: 'hunter2',
    });
    expect(fill).toStrictEqual({ kind: 'fill', target: 'Email' });
    expect(select).toStrictEqual({ kind: 'select-option', target: 'Email' });
    expect(dialog).toStrictEqual({
      kind: 'dialog',
      target: 'prompt "Name?" → accept',
    });
    expect(JSON.stringify([fill, select, dialog])).not.toContain('hunter2');
  });

  it('shows the dialog text, and says when no answer was recorded', () => {
    const base = {
      ...BASE,
      kind: 'dialog' as const,
      dialogType: 'confirm' as const,
      defaultValue: '',
      ordinal: 1,
      promptText: null,
    };
    expect(
      describeStep({ ...base, message: 'Delete it?', action: null }),
    ).toStrictEqual({
      kind: 'dialog',
      target: 'confirm "Delete it?" → no answer',
    });
    const long = describeStep({
      ...base,
      message: 'x'.repeat(300),
      action: 'dismiss',
    });
    expect(long.target.length).toBeLessThan(120);
    expect(long.target).toContain('…');
  });

  it('marks a step on another tab and strips control characters', () => {
    const description = describeStep({
      ...BASE,
      pageId: 'page2',
      kind: 'hover',
      target: { ...EMAIL, description: 'Evil\u001b[2J' },
    });
    expect(description).toStrictEqual({
      kind: 'hover',
      target: '[page2] Evil·[2J',
    });
  });

  it.each([
    ['about:blank', 'about:blank'],
    ['https://user:pw@example.com/a?x=1#y', 'https://example.com/a'],
    ['https://example.com', 'https://example.com/'],
  ])('shows only where %s points', (url, shown) => {
    expect(describeStep({ ...BASE, kind: 'goto', url })).toStrictEqual({
      kind: 'goto',
      target: shown,
    });
  });

  it.each([
    ['data:text/html,<p>secret-token</p>', 'data:'],
    ['file:///Users/me/Private/tax-2025.pdf', 'file:'],
    ['blob:https://example.com/0a1b-2c3d', 'blob:'],
  ])('shows only the scheme of %s', (url, shown) => {
    expect(describeStep({ ...BASE, kind: 'goto', url }).target).toBe(shown);
    expect(describeStep({ ...BASE, kind: 'wait-for-url', url }).target).toBe(
      shown,
    );
  });

  it('shows only the scheme of a page opened on a data url', () => {
    const event = {
      ...BASE,
      kind: 'page-opened',
      openerPageId: 'page1',
      cause: 'user',
      url: 'data:text/html,<p>secret</p>',
    } as const;
    expect(describeStep(event).target).toBe('data:');
  });

  it('lets a caller place the url itself, so the run log can redact it whole', () => {
    const place = (url: string): string => `<${url.length}:${url}>`;
    const url = 'https://u:p@example.com/a?x=1#y';
    expect(describeStep({ ...BASE, kind: 'goto', url }, place).target).toBe(
      `<${url.length}:${url}>`,
    );
    expect(
      describeStep(
        { ...BASE, pageId: 'page2', kind: 'wait-for-url', url: 'about:x' },
        place,
      ).target,
    ).toBe('[page2] <7:about:x>');
  });

  it('places nothing for a step that has no url', () => {
    const place = (): string => 'PLACED';
    expect(describeStep({ ...BASE, kind: 'reload' }, place).target).toBe('');
  });

  it('keeps an unparsable url as it is, without a query', () => {
    expect(
      describeStep({ ...BASE, kind: 'goto', url: 'not a url?x=1' }),
    ).toStrictEqual({ kind: 'goto', target: 'not a url' });
  });

  it('omits a single typed character but keeps the key name and the field', () => {
    const inField = describeStep({
      ...BASE,
      kind: 'press',
      target: EMAIL,
      key: 'p',
    });
    const alone = describeStep({
      ...BASE,
      kind: 'press',
      target: null,
      key: '7',
    });
    expect(inField).toStrictEqual({ kind: 'press', target: 'Email' });
    expect(alone).toStrictEqual({ kind: 'press', target: '' });
  });

  it('keeps a named key such as Enter or ArrowDown', () => {
    expect(
      describeStep({ ...BASE, kind: 'press', target: EMAIL, key: 'Enter' }),
    ).toStrictEqual({ kind: 'press', target: 'Enter in Email' });
    expect(
      describeStep({ ...BASE, kind: 'press', target: null, key: 'ArrowDown' }),
    ).toStrictEqual({ kind: 'press', target: 'ArrowDown' });
  });

  describe('input sources', () => {
    const fill = (value: unknown, isSensitive = false) =>
      ({
        ...BASE,
        kind: 'fill',
        target: EMAIL,
        value,
        isSensitive,
      }) as RecordingEvent;

    it.each([
      [
        { kind: 'input', name: 'from', format: 'dd/MM/yyyy' },
        'Email ← {from|dd/MM/yyyy}',
      ],
      [{ kind: 'input', name: 'people' }, 'Email ← {people}'],
      [
        { kind: 'input', name: 'from', format: 'd MMMM yyyy', language: 'es' },
        'Email ← {from|d MMMM yyyy|es}',
      ],
      [
        { kind: 'template', text: '{people} people from {from|iso}' },
        'Email ← {people} people from {from|iso}',
      ],
    ])('shows a fill bound to %j by its source', (value, target) => {
      expect(describeStep(fill(value)).target).toBe(target);
    });

    it('shows only the placeholders of a sensitive template', () => {
      const value = { kind: 'template', text: 'pass{pin}word{suffix}' };
      expect(describeStep(fill(value, true)).target).toBe(
        'Email ← {pin} {suffix}',
      );
    });

    it.each([
      [
        'https://clinic.example/slots?service={service}',
        'https://clinic.example/slots ← {service}',
      ],
      [
        'https://clinic.example/{room}/slots?token=t0k3n&day={from|iso}#top',
        'https://clinic.example/{room}/slots ← {from|iso}',
      ],
      [
        'https://clinic.example/slots?token=t0k3n',
        'https://clinic.example/slots',
      ],
      ['https://clinic.example/{room}', 'https://clinic.example/{room}'],
      [
        'https://user:pw0rd@clinic.example/{room}',
        'https://clinic.example/{room}',
      ],
      [
        'https://user:pw0rd@clinic.example/{room}?token=t0k3n&day={from|iso}',
        'https://clinic.example/{room} ← {from|iso}',
      ],
    ])(
      'strips the query of URL template %s and keeps its inputs',
      (text, shown) => {
        const event = {
          ...BASE,
          kind: 'goto',
          url: { kind: 'template', text },
        } as RecordingEvent;
        expect(describeStep(event).target).toBe(shown);
      },
    );

    it('shows compared inputs by name', () => {
      const predicate: Predicate = {
        kind: 'all',
        predicates: [
          { kind: 'input-is-true', name: 'book' },
          {
            kind: 'count',
            target: SAVE,
            comparison: '>=',
            value: { kind: 'input', name: 'people' },
          },
          {
            kind: 'url',
            operator: 'contains',
            value: { kind: 'input', name: 'service' },
            isCaseSensitive: true,
          },
          {
            kind: 'date',
            target: SAVE,
            source: { kind: 'text' },
            formats: ['iso'],
            range: {
              kind: 'on-or-after',
              date: { kind: 'input', name: 'from' },
            },
          },
        ],
      };
      expect(describeCondition({ predicate, windowMs: 0 })).toBe(
        '{book} is true and count of Save button >= {people} and URL contains {service} and date in text of Save button on or after {from}',
      );
    });
  });

  describe('conditions', () => {
    const text = { kind: 'text' } as const;
    const days = (n: number) => ({ kind: 'relative', days: n }) as const;

    it.each<[Predicate, string]>([
      [
        { kind: 'element', target: SAVE, state: 'visible' },
        'Save button is visible',
      ],
      [
        {
          kind: 'text',
          target: EMAIL,
          source: { kind: 'attribute', name: 'title' },
          operator: 'contains',
          value: { kind: 'literal', text: 'Hi' },
          isCaseSensitive: false,
        },
        'title of Email contains "Hi" (any case)',
      ],
      [
        {
          kind: 'url',
          operator: 'equals',
          value: { kind: 'literal', text: 'https://x.test/a?token=secret' },
          isCaseSensitive: true,
        },
        'URL equals "https://x.test/a"',
      ],
      [
        {
          kind: 'count',
          target: SAVE,
          comparison: '>=',
          value: { kind: 'literal', number: 2 },
        },
        'count of Save button >= 2',
      ],
      [
        {
          kind: 'number',
          target: EMAIL,
          source: { kind: 'value' },
          comparison: '<',
          value: { kind: 'literal', number: 1.5 },
        },
        'number in value of Email < 1.5',
      ],
      [
        {
          kind: 'date',
          target: EMAIL,
          source: text,
          formats: ['iso'],
          range: { kind: 'on-or-after', date: days(2) },
        },
        'date in text of Email on or after today+2',
      ],
      [
        {
          kind: 'date',
          target: EMAIL,
          source: text,
          formats: ['iso'],
          range: {
            kind: 'between',
            from: days(-1),
            to: { kind: 'absolute', date: '2026-12-31' },
          },
        },
        'date in text of Email between today-1 and 2026-12-31',
      ],
      [
        {
          kind: 'any',
          predicates: [
            {
              kind: 'not',
              predicate: { kind: 'element', target: SAVE, state: 'exists' },
            },
            {
              kind: 'all',
              predicates: [
                { kind: 'element', target: EMAIL, state: 'enabled' },
                { kind: 'element', target: SAVE, state: 'hidden' },
              ],
            },
          ],
        },
        'not (Save button exists) or (Email is enabled and Save button is hidden)',
      ],
    ])('describes %j', (predicate, expected) => {
      expect(describeCondition({ predicate, windowMs: 0 })).toBe(expected);
    });

    it('describes an if step by its condition and window, on its tab', () => {
      const step: RecordingEvent = {
        ...BASE,
        pageId: 'page2',
        kind: 'if',
        condition: {
          predicate: { kind: 'element', target: SAVE, state: 'visible' },
          windowMs: 2500,
        },
        then: [],
        else: [],
      };
      expect(describeStep(step)).toEqual({
        kind: 'if',
        target: '[page2] Save button is visible within 2.5 s',
      });
    });
  });
});
