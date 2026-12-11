import { describe, expect, it } from 'vitest';

import {
  inputSchemaOf,
  inputViewsOf,
} from '../../../src/mcp-server/domain/input-schema.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';

const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  description: 'First day to look for a slot.',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};
const PEOPLE: InputDeclaration = {
  name: 'people',
  type: 'number',
  isRequired: false,
  default: 1,
  min: 1,
  max: 8,
  isInteger: true,
};
const PIN: InputDeclaration = {
  name: 'pin',
  type: 'string',
  isRequired: true,
  isSensitive: true,
};

describe('src/mcp-server/domain/input-schema.ts', () => {
  describe('inputSchemaOf', () => {
    it('types each input and requires only the ones without a default', () => {
      expect(inputSchemaOf([FROM, PEOPLE, PIN])).toStrictEqual({
        type: 'object',
        additionalProperties: false,
        properties: {
          from: {
            type: 'string',
            description:
              'First day to look for a slot. A day yyyy-MM-dd, today, +N or -N.',
            pattern: '^(\\d{4}-\\d{2}-\\d{2}|today|[+-]\\d{1,4})$',
            default: '+1',
          },
          people: {
            type: 'integer',
            minimum: 1,
            maximum: 8,
            default: 1,
          },
          pin: { type: 'string', writeOnly: true },
        },
        required: ['pin'],
      });
    });

    it('requires nothing when every input has a default', () => {
      const schema = inputSchemaOf([FROM]);

      expect(schema).not.toHaveProperty('required');
    });

    it('describes a recording with no input as an empty object', () => {
      expect(inputSchemaOf([])).toStrictEqual({
        type: 'object',
        additionalProperties: false,
        properties: {},
      });
    });

    it('lists the options, the length bounds and the booleans of the rest', () => {
      const schema = inputSchemaOf([
        {
          name: 'room',
          type: 'string',
          isRequired: false,
          default: 'north',
          options: ['north', 'south'],
          minLength: 2,
          maxLength: 9,
        },
        { name: 'wantsTea', type: 'boolean', isRequired: false, default: true },
        { name: 'count', type: 'number', isRequired: true },
        {
          name: 'day',
          type: 'date',
          isRequired: false,
          default: { kind: 'absolute', date: '2027-02-01' },
        },
      ]);

      expect(schema.properties).toStrictEqual({
        room: {
          type: 'string',
          enum: ['north', 'south'],
          minLength: 2,
          maxLength: 9,
          default: 'north',
        },
        wantsTea: { type: 'boolean', default: true },
        count: { type: 'number' },
        day: expect.objectContaining({ default: '2027-02-01' }) as unknown,
      });
    });
  });

  describe('inputViewsOf', () => {
    it('keeps what a client needs to fill an input in', () => {
      expect(inputViewsOf([FROM, PEOPLE])).toStrictEqual([FROM, PEOPLE]);
    });

    it('never carries a default or options of a sensitive input', () => {
      const leaky = {
        ...PIN,
        default: 'hunter2',
        options: ['hunter2'],
      } as unknown as InputDeclaration;

      const [view] = inputViewsOf([leaky]);

      expect(JSON.stringify(view)).not.toContain('hunter2');
      expect(view).toMatchObject({ name: 'pin', isSensitive: true });
    });
  });
});
