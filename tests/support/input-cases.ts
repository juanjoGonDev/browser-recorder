import type { InputResolution } from '../../src/shared/domain/resolve-inputs.ts';
import type { InputDeclaration } from '../../src/shared/domain/recording-inputs.ts';

/**
 * One table for both resolvers: the app's (TypeScript) and the generated
 * script's (JavaScript). A rule that drifts in one of them fails here.
 */
export interface InputCase {
  readonly title: string;
  readonly declarations: readonly InputDeclaration[];
  readonly supplied: Readonly<Record<string, unknown>>;
  readonly expected: InputResolution;
  /** The day relative dates read against; `INPUT_CASES_TODAY` when absent. */
  readonly today?: string;
}

export const INPUT_CASES_TODAY = '2027-01-14';

const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
  min: { kind: 'relative', days: 0 },
  max: { kind: 'absolute', date: '2027-12-31' },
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
const SERVICE: InputDeclaration = {
  name: 'service',
  type: 'string',
  isRequired: false,
  default: 'Check-up',
  options: ['Check-up', 'Cleaning'],
};
const BOOK: InputDeclaration = {
  name: 'book',
  type: 'boolean',
  isRequired: false,
  default: false,
};
const PIN: InputDeclaration = {
  name: 'pin',
  type: 'string',
  isRequired: true,
  isSensitive: true,
  minLength: 4,
  maxLength: 6,
};
const PRICE: InputDeclaration = {
  name: 'price',
  type: 'number',
  isRequired: true,
};
const NEXT_DAY: InputDeclaration = {
  name: 'on',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};
const ALL = [FROM, PEOPLE, SERVICE, BOOK];

function resolved(values: Record<string, unknown>): InputResolution {
  return { kind: 'resolved', values } as InputResolution;
}

function invalid(...issues: [string, string][]): InputResolution {
  return {
    kind: 'invalid',
    issues: issues.map(([name, message]) => ({ name, message })),
  };
}

export const INPUT_CASES: readonly InputCase[] = [
  {
    title: 'no declarations and nothing supplied',
    declarations: [],
    supplied: {},
    expected: resolved({}),
  },
  {
    title: 'defaults, a relative date among them',
    declarations: ALL,
    supplied: {},
    expected: resolved({
      from: '2027-01-15',
      people: 1,
      service: 'Check-up',
      book: false,
    }),
  },
  {
    title: 'text for every type',
    declarations: ALL,
    supplied: { from: '+3', people: '2', service: 'Cleaning', book: 'true' },
    expected: resolved({
      from: '2027-01-17',
      people: 2,
      service: 'Cleaning',
      book: true,
    }),
  },
  {
    title: 'JSON values of the right type',
    declarations: [PEOPLE, BOOK, FROM],
    supplied: { people: 8, book: true, from: '2027-03-01' },
    expected: resolved({ people: 8, book: true, from: '2027-03-01' }),
  },
  {
    title: 'today and a decimal number',
    declarations: [FROM, PRICE],
    supplied: { from: 'today', price: '-12.50' },
    expected: resolved({ from: '2027-01-14', price: -12.5 }),
  },
  {
    title: 'a number written with a dot, never with a thousands separator',
    declarations: [PRICE],
    supplied: { price: '1.234' },
    expected: resolved({ price: 1.234 }),
  },
  {
    title: 'a number too large to be finite is refused',
    declarations: [PRICE],
    supplied: { price: '9'.repeat(400) },
    expected: invalid(['price', 'Input "price" must be a number.']),
  },
  {
    title: 'a relative day keeps a year below 100',
    declarations: [NEXT_DAY],
    supplied: {},
    today: '0050-01-01',
    expected: resolved({ on: '0050-01-02' }),
  },
  {
    title: 'a relative default past year 9999 is refused',
    declarations: [NEXT_DAY],
    supplied: {},
    today: '9999-12-31',
    expected: invalid([
      'on',
      'Input "on" must be a day written yyyy-MM-dd, today, +N or -N.',
    ]),
  },
  {
    title: 'a relative value past year 9999 is refused',
    declarations: [{ ...NEXT_DAY, default: undefined }],
    supplied: { on: '+1' },
    today: '9999-12-31',
    expected: invalid([
      'on',
      'Input "on" must be a day written yyyy-MM-dd, today, +N or -N.',
    ]),
  },
  {
    title: 'a relative bound past year 9999 is refused',
    declarations: [
      { ...NEXT_DAY, default: undefined, max: { kind: 'relative', days: 1 } },
    ],
    supplied: { on: 'today' },
    today: '9999-12-31',
    expected: invalid([
      'on',
      'Input "on" has a bound outside the years 0000 to 9999.',
    ]),
  },
  {
    title: 'a number written with a decimal comma is refused',
    declarations: [PRICE],
    supplied: { price: '1,5' },
    expected: invalid(['price', 'Input "price" must be a number.']),
  },
  {
    title: 'values in declaration order whatever the order supplied',
    declarations: [PEOPLE, FROM],
    supplied: { from: '2027-02-01', people: 3 },
    expected: resolved({ people: 3, from: '2027-02-01' }),
  },
  {
    title: 'a missing required input',
    declarations: [PIN],
    supplied: {},
    expected: invalid(['pin', 'Input "pin" is required.']),
  },
  {
    title: 'an unknown name, listing the declared ones',
    declarations: [FROM, PEOPLE],
    supplied: { form: '+1' },
    expected: invalid([
      'form',
      'Input "form" is not declared; this recording declares from, people.',
    ]),
  },
  {
    title: 'a name that is not a name, and no declarations',
    declarations: [],
    supplied: { 'bad name\n': 1 },
    expected: invalid([
      'bad name\n',
      'An input name is not valid; this recording declares no inputs.',
    ]),
  },
  {
    title: 'a name on the object prototype',
    declarations: [PEOPLE],
    supplied: JSON.parse('{"constructor": 2}') as Record<string, unknown>,
    expected: invalid([
      'constructor',
      'Input "constructor" is not declared; this recording declares people.',
    ]),
  },
  {
    title: 'wrong types',
    declarations: [FROM, PEOPLE, SERVICE, BOOK],
    supplied: { from: 20_270_101, people: '2 people', service: 3, book: 'yes' },
    expected: invalid(
      [
        'from',
        'Input "from" must be a day written yyyy-MM-dd, today, +N or -N.',
      ],
      ['people', 'Input "people" must be a number.'],
      ['service', 'Input "service" must be text.'],
      ['book', 'Input "book" must be true or false.'],
    ),
  },
  {
    title: 'a day that does not exist and a distance past the limit',
    declarations: [FROM, { ...FROM, name: 'to' }],
    supplied: { from: '2027-02-30', to: '+3661' },
    expected: invalid(
      [
        'from',
        'Input "from" must be a day written yyyy-MM-dd, today, +N or -N.',
      ],
      ['to', 'Input "to" must be a day written yyyy-MM-dd, today, +N or -N.'],
    ),
  },
  {
    title: 'bounds of numbers',
    declarations: [
      PEOPLE,
      { ...PEOPLE, name: 'guests' },
      { ...PEOPLE, name: 'kids' },
    ],
    supplied: { people: 9, guests: 0, kids: '1.5' },
    expected: invalid(
      ['people', 'Input "people" must be at most 8.'],
      ['guests', 'Input "guests" must be at least 1.'],
      ['kids', 'Input "kids" must be a whole number.'],
    ),
  },
  {
    title: 'bounds of dates against today',
    declarations: [FROM, { ...FROM, name: 'until' }],
    supplied: { from: '-1', until: '2028-01-01' },
    expected: invalid(
      ['from', 'Input "from" must be on or after 2027-01-14.'],
      ['until', 'Input "until" must be on or before 2027-12-31.'],
    ),
  },
  {
    title: 'options and lengths, never quoting a sensitive value',
    declarations: [SERVICE, PIN],
    supplied: { service: 'Filling', pin: '123' },
    expected: invalid(
      ['service', 'Input "service" must be one of "Check-up", "Cleaning".'],
      ['pin', 'Input "pin" must be at least 4 characters.'],
    ),
  },
  {
    title: 'a value over the longest length',
    declarations: [PIN],
    supplied: { pin: '1234567' },
    expected: invalid(['pin', 'Input "pin" must be at most 6 characters.']),
  },
  {
    title: 'null is not a value',
    declarations: [PRICE],
    supplied: { price: null },
    expected: invalid(['price', 'Input "price" must be a number.']),
  },
  {
    title: 'every problem at once, unknown names first',
    declarations: [PIN, PEOPLE],
    supplied: { people: 'many', extra: true },
    expected: invalid(
      [
        'extra',
        'Input "extra" is not declared; this recording declares pin, people.',
      ],
      ['pin', 'Input "pin" is required.'],
      ['people', 'Input "people" must be a number.'],
    ),
  },
];
