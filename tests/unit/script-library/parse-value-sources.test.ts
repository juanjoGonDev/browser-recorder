import { describe, expect, it } from 'vitest';

import {
  checkReferences,
  readFillValue,
  readUrlValue,
} from '../../../src/script-library/domain/parse-value-sources.ts';
import type { Predicate } from '../../../src/shared/domain/condition.ts';
import { RecordingFormatError } from '../../../src/shared/domain/recording-format-error.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type {
  FillValue,
  InputDeclaration,
} from '../../../src/shared/domain/recording-inputs.ts';
import { ACCEPT_TARGET, visibleIf } from '../../support/tui-fixtures.ts';

const INPUTS: readonly InputDeclaration[] = [
  { name: 'from', type: 'date', isRequired: true },
  { name: 'service', type: 'string', isRequired: true },
  { name: 'people', type: 'number', isRequired: true },
  { name: 'book', type: 'boolean', isRequired: true },
  { name: 'pin', type: 'string', isRequired: true, isSensitive: true },
];

function fieldOf(action: () => unknown): string {
  try {
    action();
  } catch (error) {
    if (error instanceof RecordingFormatError) return error.field;
    throw error;
  }
  return 'accepted';
}

function fill(value: FillValue): RecordingEvent {
  return {
    kind: 'fill',
    offsetMs: 0,
    pageId: 'page1',
    target: ACCEPT_TARGET,
    value,
    isSensitive: false,
  };
}

function goto(text: string): RecordingEvent {
  return {
    kind: 'goto',
    offsetMs: 0,
    pageId: 'page1',
    url: { kind: 'template', text },
  };
}

function when(
  predicate: Predicate,
  then: RecordingEvent[] = [],
): RecordingEvent {
  const step = visibleIf(0, then);
  return { ...step, condition: { predicate, windowMs: 0 } } as RecordingEvent;
}

function checked(...events: RecordingEvent[]): string {
  return fieldOf(() => {
    checkReferences(events, INPUTS);
  });
}

const dateOn = (name: string): Predicate => ({
  kind: 'date',
  target: ACCEPT_TARGET,
  source: { kind: 'text' },
  formats: ['iso'],
  range: { kind: 'on-or-after', date: { kind: 'input', name } },
});

describe('src/script-library/domain/parse-value-sources.ts', () => {
  describe('fill values', () => {
    it('reads recorded text, an input with a format and a template', () => {
      const input = {
        kind: 'input',
        name: 'from',
        format: 'dd/MM/yyyy',
        language: 'es',
      };
      const template = { kind: 'template', text: '{people} from {from|iso}' };
      expect(readFillValue('typed', 'v')).toBe('typed');
      expect(readFillValue(input, 'v')).toEqual(input);
      expect(readFillValue(template, 'v')).toEqual(template);
    });

    it.each([
      [{ kind: 'secret', name: 'from' }, 'v.kind'],
      [{ kind: 'input', name: 'From' }, 'v.name'],
      [{ kind: 'input', name: 'from', format: 'yyyy' }, 'v.format'],
      [{ kind: 'input', name: 'from', language: 'fr' }, 'v.language'],
      [{ kind: 'input', name: 'from', code: 'x' }, 'v.code'],
      [{ kind: 'template', text: '{from' }, 'v.text'],
      [42, 'v'],
    ])('refuses %j at %s', (value, field) => {
      expect(fieldOf(() => readFillValue(value, 'v'))).toBe(field);
    });
  });

  describe('URL templates', () => {
    it('reads a template whose origin is written out', () => {
      const url = {
        kind: 'template',
        text: 'https://clinic.example/s?x={service}',
      };
      expect(readUrlValue(url, 'u')).toEqual(url);
      expect(readUrlValue('https://x.test/', 'u')).toBe('https://x.test/');
    });

    it('refuses a placeholder in the host and an input source', () => {
      const host = { kind: 'template', text: 'https://{site}/book' };
      expect(fieldOf(() => readUrlValue(host, 'u'))).toBe('u.text');
      expect(() => readUrlValue(host, 'u')).toThrow(/scheme, host and port/u);
      const input = { kind: 'input', name: 'site' };
      expect(fieldOf(() => readUrlValue(input, 'u'))).toBe('u.kind');
    });
  });

  describe('references', () => {
    it('accepts every place an input of the right type can go', () => {
      expect(
        checked(
          fill({ kind: 'input', name: 'from', format: 'iso' }),
          fill({ kind: 'input', name: 'people' }),
          fill({ kind: 'template', text: '{service} on {from|d MMMM yyyy}' }),
          goto('https://a.test/{people}/{from}'),
          when(
            {
              kind: 'all',
              predicates: [
                dateOn('from'),
                { kind: 'input-is-true', name: 'book' },
                {
                  kind: 'url',
                  operator: 'contains',
                  value: { kind: 'input', name: 'service' },
                  isCaseSensitive: true,
                },
                {
                  kind: 'count',
                  target: ACCEPT_TARGET,
                  comparison: '>=',
                  value: { kind: 'input', name: 'people' },
                },
              ],
            },
            [fill('x')],
          ),
        ),
      ).toBe('accepted');
    });

    it('names the path of an input that is not declared', () => {
      expect(checked(fill('a'), fill({ kind: 'input', name: 'form' }))).toBe(
        'events[1].value.name',
      );
      expect(() => {
        checkReferences([fill({ kind: 'input', name: 'form' })], INPUTS);
      }).toThrow(
        /events\[0\]\.value\.name must be a declared input, not "form"/u,
      );
    });

    it('names the reference and the type a place expects', () => {
      expect(checked(when(dateOn('service')))).toBe(
        'events[0].condition.predicate.range.date.name',
      );
      expect(() => {
        checkReferences([when(dateOn('service'))], INPUTS);
      }).toThrow(/must be a date input, but "service" is a string input/u);
    });

    it('finds references in branches and nested predicates', () => {
      const negated: Predicate = {
        kind: 'not',
        predicate: { kind: 'input-is-true', name: 'people' },
      };
      expect(checked(when(negated))).toBe(
        'events[0].condition.predicate.predicate.name',
      );
      const branch = when(dateOn('from'), [
        fill({ kind: 'input', name: 'book' }),
      ]);
      expect(checked(branch)).toBe('events[0].then[0].value.name');
    });

    it('allows a format only on a date input', () => {
      expect(
        checked(fill({ kind: 'input', name: 'people', format: 'iso' })),
      ).toBe('events[0].value.name');
      expect(checked(fill({ kind: 'template', text: '{service|iso}' }))).toBe(
        'events[0].value.text',
      );
    });

    it('keeps sensitive inputs out of URLs but not out of fills', () => {
      expect(checked(goto('https://a.test/?p={pin}'))).toBe(
        'events[0].url.text',
      );
      expect(checked(fill({ kind: 'input', name: 'pin' }))).toBe('accepted');
    });
  });
});
