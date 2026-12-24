import { DATE_FORMATS } from '../../shared/domain/condition.ts';
import {
  BOOLEAN,
  COMPARISON,
  INTEGER,
  NUMBER,
  TEXT,
  object,
  ref,
  tagged,
  type Schema,
} from './schema-parts.ts';

const INPUT_REFERENCE = tagged('input', { name: TEXT });
const CHECKS = {
  element: {
    state: { enum: ['exists', 'visible', 'hidden', 'enabled', 'disabled'] },
  },
  text: {
    source: ref('ValueSource'),
    operator: { enum: ['contains', 'equals', 'matches'] },
    value: ref('TextValue'),
    isCaseSensitive: BOOLEAN,
  },
  number: {
    source: ref('ValueSource'),
    comparison: COMPARISON,
    value: ref('NumberValue'),
  },
  date: {
    source: ref('ValueSource'),
    formats: {
      type: 'array',
      items: { enum: [...DATE_FORMATS] },
      description: 'Tried in order; the first that finds a date wins.',
    },
    range: ref('DateRange'),
  },
};

function check(kind: keyof typeof CHECKS, hasTarget: boolean): Schema {
  return tagged(kind, {
    ...(hasTarget ? { target: ref('Target') } : {}),
    ...CHECKS[kind],
  });
}

function combinators(of: string): readonly Schema[] {
  return [
    tagged('not', { predicate: ref(of) }),
    tagged('all', { predicates: { type: 'array', items: ref(of) } }),
    tagged('any', { predicates: { type: 'array', items: ref(of) } }),
  ];
}

const DAY = {
  oneOf: [
    tagged('absolute', { date: { ...TEXT, description: 'yyyy-MM-dd' } }),
    tagged('relative', { days: { ...INTEGER, description: '0 is today.' } }),
  ],
};

/** The `$defs` of conditions: what the page must show, and for how long. */
export const CONDITION_ENTRIES: readonly (readonly [string, Schema])[] = [
  [
    'ValueSource',
    {
      oneOf: [
        tagged('text'),
        tagged('value'),
        tagged('attribute', { name: TEXT }),
      ],
    },
  ],
  [
    'TextValue',
    { oneOf: [tagged('literal', { text: TEXT }), INPUT_REFERENCE] },
  ],
  [
    'NumberValue',
    {
      oneOf: [tagged('literal', { number: NUMBER }), INPUT_REFERENCE],
    },
  ],
  ['DateValue', { oneOf: [...DAY.oneOf, INPUT_REFERENCE] }],
  [
    'DateRange',
    {
      oneOf: [
        object(
          {
            kind: {
              enum: ['before', 'on-or-before', 'on', 'on-or-after', 'after'],
            },
            date: ref('DateValue'),
          },
          ['kind', 'date'],
        ),
        tagged('between', { from: ref('DateValue'), to: ref('DateValue') }),
      ],
    },
  ],
  [
    'CandidateCheck',
    {
      oneOf: [
        check('element', false),
        check('text', false),
        check('number', false),
        check('date', false),
        ...combinators('CandidateCheck'),
      ],
    },
  ],
  [
    'Predicate',
    {
      oneOf: [
        check('element', true),
        check('text', true),
        check('number', true),
        check('date', true),
        tagged('url', {
          operator: CHECKS.text.operator,
          value: ref('TextValue'),
          isCaseSensitive: BOOLEAN,
        }),
        tagged('count', {
          target: ref('Target'),
          comparison: COMPARISON,
          value: ref('NumberValue'),
        }),
        tagged('input-is-true', { name: TEXT }),
        tagged('result', {
          name: {
            ...TEXT,
            description: 'An earlier extract of type number or money.',
          },
          comparison: COMPARISON,
          value: ref('NumberValue'),
        }),
        tagged('some', {
          target: ref('Target'),
          where: ref('CandidateCheck'),
          maxCandidates: INTEGER,
        }),
        ...combinators('Predicate'),
      ],
    },
  ],
  [
    'Condition',
    object(
      {
        predicate: ref('Predicate'),
        windowMs: {
          ...INTEGER,
          description: 'How long to keep checking, 0 to 60 s.',
        },
      },
      ['predicate', 'windowMs'],
    ),
  ],
];
