import type { Transform } from '../../src/shared/domain/result-step.ts';

export interface TransformCase {
  readonly title: string;
  readonly text: string;
  readonly transforms: readonly Transform[];
  readonly expected: unknown;
  readonly code?: string;
}

const EUROPEAN = { decimal: ',', group: '.' } as const;
const ENGLISH = { decimal: '.', group: ',' } as const;

export const TRANSFORM_CASES: readonly TransformCase[] = [
  {
    title: 'trims',
    text: '  S  ',
    transforms: [{ kind: 'trim' }],
    expected: 'S',
  },
  {
    title: 'collapses whitespace',
    text: ' a \n  b\t c ',
    transforms: [{ kind: 'collapse-whitespace' }],
    expected: 'a b c',
  },
  {
    title: 'lowercases',
    text: 'In STOCK',
    transforms: [{ kind: 'lowercase' }],
    expected: 'in stock',
  },
  {
    title: 'matches a group',
    text: 'Order #1234 shipped',
    transforms: [{ kind: 'match', pattern: '#(\\d+)', group: 1 }],
    expected: '1234',
  },
  {
    title: 'fails a match that finds nothing',
    text: 'no order',
    transforms: [{ kind: 'match', pattern: '#(\\d+)', group: 1 }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'reads a European number',
    text: '1.234,5 units',
    transforms: [{ kind: 'number', ...EUROPEAN }],
    expected: 1234.5,
  },
  {
    title: 'reads an English number',
    text: '1,234.5',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: 1234.5,
  },
  {
    title: 'reads a negative number with the Unicode minus',
    text: '\u22125,5',
    transforms: [{ kind: 'number', ...EUROPEAN }],
    expected: -5.5,
  },
  {
    title: 'reads a space grouped number',
    text: '1\u00a0234,5',
    transforms: [{ kind: 'number', decimal: ',', group: ' ' }],
    expected: 1234.5,
  },
  {
    title: 'refuses a number written for another locale',
    text: '1,234.5',
    transforms: [{ kind: 'number', ...EUROPEAN }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses text without a number',
    text: 'N/A',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses more than 15 digits',
    text: '1234567890123456',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'reads a euro amount',
    text: '1.234,56 \u20ac',
    transforms: [{ kind: 'money', ...EUROPEAN }],
    expected: { amount: 1234.56, currency: 'EUR' },
  },
  {
    title: 'reads a pound amount',
    text: '\u00a312.50',
    transforms: [{ kind: 'money', ...ENGLISH }],
    expected: { amount: 12.5, currency: 'GBP' },
  },
  {
    title: 'refuses a dollar amount without a currency',
    text: '$1,299.00',
    transforms: [{ kind: 'money', ...ENGLISH }],
    expected: null,
    code: 'ambiguous-currency',
  },
  {
    title: 'reads a dollar amount with a declared currency',
    text: '$1,299.00',
    transforms: [{ kind: 'money', ...ENGLISH, currency: 'USD' }],
    expected: { amount: 1299, currency: 'USD' },
  },
  {
    title: 'reads a dollar amount with a symbol map',
    text: 'US$ 5.00',
    transforms: [{ kind: 'money', ...ENGLISH, symbols: { US$: 'USD' } }],
    expected: { amount: 5, currency: 'USD' },
  },
  {
    title: 'fails a money text without digits before the currency',
    text: 'N/A \u20ac',
    transforms: [{ kind: 'money', ...EUROPEAN }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'keeps the sign before a currency',
    text: '-$5.00',
    transforms: [{ kind: 'money', ...ENGLISH, currency: 'USD' }],
    expected: { amount: -5, currency: 'USD' },
  },
  {
    title: 'keeps the sign before a euro symbol',
    text: '-\u20ac12,50',
    transforms: [{ kind: 'money', ...EUROPEAN }],
    expected: { amount: -12.5, currency: 'EUR' },
  },
  {
    title: 'keeps a spaced sign that leads the text',
    text: '- 12,50 \u20ac',
    transforms: [{ kind: 'number', ...EUROPEAN }],
    expected: -12.5,
  },
  {
    title: 'keeps a sign after the currency',
    text: '$-5.00',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: -5,
  },
  {
    title: 'reads a leading decimal mark',
    text: '$.99',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: 0.99,
  },
  {
    title: 'ignores the dot of an abbreviation',
    text: 'Rs.500',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: 500,
  },
  {
    title: 'reads a typographic apostrophe group',
    text: '1\u2019234.50',
    transforms: [{ kind: 'number', decimal: '.', group: "'" }],
    expected: 1234.5,
  },
  {
    title: 'refuses an apostrophe in another locale',
    text: '1\u2019234',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses an amount in parentheses',
    text: '(1,234.00)',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses a second number',
    text: '10 - 20',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses a hyphen glued to a word',
    text: 'SKU-123',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses a spaced dash after words',
    text: 'Total - 12',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses a trailing minus',
    text: '12,50 -',
    transforms: [{ kind: 'number', ...EUROPEAN }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses a dash that is not a minus',
    text: '\u2013 12',
    transforms: [{ kind: 'number', ...ENGLISH }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses two amounts in two currencies',
    text: '\u00a34.00 (5 \u20ac)',
    transforms: [{ kind: 'money', ...ENGLISH }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'refuses two currencies around one amount',
    text: '\u00a34.00 \u20ac',
    transforms: [{ kind: 'money', ...ENGLISH }],
    expected: null,
    code: 'ambiguous-currency',
  },
  {
    title: 'prefers the longest symbol',
    text: 'C$5',
    transforms: [
      { kind: 'money', ...ENGLISH, symbols: { $: 'USD', C$: 'CAD' } },
    ],
    expected: { amount: 5, currency: 'CAD' },
  },
  {
    title: 'reads yes as true',
    text: ' Yes ',
    transforms: [{ kind: 'boolean' }],
    expected: true,
  },
  {
    title: 'reads off as false',
    text: 'OFF',
    transforms: [{ kind: 'boolean' }],
    expected: false,
  },
  {
    title: 'refuses a maybe',
    text: 'maybe',
    transforms: [{ kind: 'boolean' }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'reads a European date as ISO',
    text: '19/12/2026',
    transforms: [{ kind: 'date', formats: ['dd/MM/yyyy'] }],
    expected: '2026-12-19',
  },
  {
    title: 'reads a named month',
    text: '3 marzo 2027',
    transforms: [{ kind: 'date', formats: ['d MMMM yyyy'] }],
    expected: '2027-03-03',
  },
  {
    title: 'refuses text that is not a date',
    text: 'soon',
    transforms: [{ kind: 'date', formats: ['iso'] }],
    expected: null,
    code: 'parse-failed',
  },
  {
    title: 'chains transforms in order',
    text: ' PRICE: 12,50 \u20ac ',
    transforms: [
      { kind: 'trim' },
      { kind: 'lowercase' },
      { kind: 'match', pattern: '([\\d,]+ \u20ac)', group: 1 },
      { kind: 'money', decimal: ',', group: '.' },
    ],
    expected: { amount: 12.5, currency: 'EUR' },
  },
];
