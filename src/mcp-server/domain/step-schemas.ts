import { DATE_FORMATS } from '../../shared/domain/condition.ts';
import {
  DECIMAL_MARKS,
  EXTRACT_SOURCE_KINDS,
  GROUP_MARKS,
  RESULT_TYPES,
  TRANSFORM_KINDS,
} from '../../shared/domain/result-step.ts';
import { CONDITION_ENTRIES } from './condition-schemas.ts';
import {
  BOOLEAN,
  INTEGER,
  MODIFIERS,
  NUMBER,
  TEXT,
  TEXT_LIST,
  nullable,
  object,
  ref,
  tagged,
  type Schema,
} from './schema-parts.ts';

/** The kinds that act on one element, with the fields each adds. */
const TARGET_STEPS: Readonly<Record<string, Schema>> = {
  click: {
    target: ref('Target'),
    button: { enum: ['left', 'middle', 'right'] },
    modifiers: MODIFIERS,
  },
  dblclick: { target: ref('Target'), modifiers: MODIFIERS },
  hover: { target: ref('Target') },
  check: { target: ref('Target'), checked: BOOLEAN },
  'select-option': { target: ref('Target'), values: TEXT_LIST },
  fill: {
    target: ref('Target'),
    value: ref('FillValue'),
    isSensitive: {
      ...BOOLEAN,
      description: 'A sensitive fill shows its value as a Masked placeholder.',
    },
  },
};

/** The kinds with no element of their own. */
const OTHER_STEPS: Readonly<Record<string, Schema>> = {
  goto: { url: { anyOf: [TEXT, ref('Masked'), ref('TemplateSource')] } },
  'wait-for-url': {
    url: { anyOf: [TEXT, ref('Masked')] },
  },
  reload: {},
  'go-back': {},
  'go-forward': {},
  'page-closed': {},
  press: { target: nullable(ref('Target')), key: TEXT },
  scroll: { target: nullable(ref('Target')), x: NUMBER, y: NUMBER },
  'drag-and-drop': { source: ref('Target'), target: ref('Target') },
  'set-input-files': { fileNames: TEXT_LIST },
  dialog: {
    dialogType: { enum: ['alert', 'confirm', 'prompt', 'beforeunload'] },
    message: TEXT,
    defaultValue: TEXT,
    ordinal: { type: 'integer', minimum: 1 },
    action: { enum: ['accept', 'dismiss', null] },
    promptText: nullable(TEXT),
  },
  'page-opened': {
    openerPageId: nullable(TEXT),
    cause: { enum: ['action', 'user'] },
    url: { anyOf: [TEXT, ref('Masked')] },
  },
};

/** The kinds that hold other steps or choose an element by a check. */
const WORKFLOW_STEPS: Readonly<Record<string, Schema>> = {
  if: {
    condition: ref('Condition'),
    then: { type: 'array', items: ref('Step') },
    else: { type: 'array', items: ref('Step') },
  },
  'pick-first': {
    target: ref('Target'),
    where: ref('CandidateCheck'),
    action: {
      anyOf: [tagged('click'), tagged('fill', { value: ref('FillValue') })],
    },
    windowMs: { ...INTEGER, description: 'How long to wait for a candidate.' },
    maxCandidates: { ...INTEGER, description: 'At most 500; 100 by default.' },
    ifNone: { enum: ['fail', 'skip'] },
  },
  repeat: {
    until: ref('Condition'),
    retryWhen: ref('Condition'),
    maxIterations: { ...INTEGER, description: 'At most 100; 12 by default.' },
    ifExhausted: { enum: ['fail', 'continue'] },
    body: { type: 'array', items: ref('Step') },
  },
};

const RESULT_STEPS: Readonly<Record<string, Schema>> = {
  assert: {
    name: { ...TEXT, description: 'Unique result name, like an input name.' },
    condition: ref('Condition'),
    onFalse: { enum: ['continue', 'stop'] },
  },
  extract: {
    name: { ...TEXT, description: 'Unique result name, like an input name.' },
    target: ref('Target'),
    source: ref('ExtractSource'),
    multiple: nullable(object({ maxItems: INTEGER }, ['maxItems'])),
    transforms: { type: 'array', items: ref('Transform') },
    type: { enum: [...RESULT_TYPES] },
    isRequired: BOOLEAN,
    windowMs: INTEGER,
  },
};

const RESULT_ENTRIES: readonly (readonly [string, Schema])[] = [
  [
    'ExtractSource',
    object({ kind: { enum: [...EXTRACT_SOURCE_KINDS] }, name: TEXT }, ['kind']),
  ],
  [
    'Transform',
    object(
      {
        kind: { enum: [...TRANSFORM_KINDS] },
        pattern: TEXT,
        group: {
          anyOf: [INTEGER, { enum: [...GROUP_MARKS] }],
          description:
            'A capture group index (match) or a group mark (number, money).',
        },
        decimal: { enum: [...DECIMAL_MARKS] },
        currency: TEXT,
        symbols: { type: 'object', additionalProperties: TEXT },
        formats: { type: 'array', items: { enum: [...DATE_FORMATS] } },
      },
      ['kind'],
    ),
  ],
];

const OPTIONAL_FIELDS: Readonly<Record<string, readonly string[]>> = {
  repeat: ['retryWhen'],
  extract: ['isRequired', 'windowMs'],
};

function stepSchema([kind, fields]: readonly [string, Schema]): Schema {
  const properties = {
    index: { ...INTEGER, description: 'Its run-order number, from 0.' },
    kind: { const: kind },
    offsetMs: INTEGER,
    pageId: { ...TEXT, description: 'page1, page2, ...' },
    ...fields,
  };
  return object(properties, [
    'index',
    'kind',
    'offsetMs',
    'pageId',
    ...Object.keys(fields).filter(
      (field) => !(OPTIONAL_FIELDS[kind] ?? []).includes(field),
    ),
  ]);
}

/** The shared `$defs` of the step tree: what `get_recording` returns. */
const ENTRIES: readonly (readonly [string, Schema])[] = [
  [
    'Masked',
    {
      type: 'object',
      description:
        'Stands for a value kept from the client; send it back unchanged to keep the value.',
      properties: {
        masked: { ...TEXT, description: '<step>/<field path>' },
        preview: {
          ...TEXT,
          description: 'A URL without its query or fragment.',
        },
      },
      required: ['masked'],
    },
  ],
  [
    'Locator',
    {
      oneOf: [
        tagged('test-id', { testId: TEXT }),
        tagged('role', { role: TEXT, name: TEXT }),
        object(
          { kind: { enum: ['label', 'placeholder', 'text'] }, text: TEXT },
          ['kind', 'text'],
        ),
        tagged('css', { selector: TEXT }),
      ],
    },
  ],
  [
    'Target',
    object(
      {
        locator: ref('Locator'),
        nth: {
          ...nullable(INTEGER),
          description: 'null matches every element.',
        },
        framePath: {
          ...TEXT_LIST,
          description: 'Iframe selectors, outermost first.',
        },
        description: TEXT,
      },
      ['locator', 'nth', 'framePath', 'description'],
    ),
  ],
  [
    'InputSource',
    tagged('input', {
      name: TEXT,
      format: { enum: [...DATE_FORMATS] },
      language: { enum: ['en', 'es'] },
    }),
  ],
  ['TemplateSource', tagged('template', { text: TEXT })],
  [
    'FillValue',
    {
      anyOf: [TEXT, ref('Masked'), ref('InputSource'), ref('TemplateSource')],
    },
  ],
  [
    'InputDeclaration',
    object(
      {
        name: TEXT,
        type: { enum: ['string', 'number', 'boolean', 'date'] },
        description: TEXT,
        isRequired: BOOLEAN,
        default: {},
        min: {},
        max: {},
        minLength: INTEGER,
        maxLength: INTEGER,
        options: TEXT_LIST,
        isInteger: BOOLEAN,
        isSensitive: BOOLEAN,
      },
      ['name', 'type', 'isRequired'],
    ),
  ],
  [
    'Step',
    {
      oneOf: Object.entries({
        ...OTHER_STEPS,
        ...TARGET_STEPS,
        ...WORKFLOW_STEPS,
        ...RESULT_STEPS,
      }).map(stepSchema),
    },
  ],
  ...RESULT_ENTRIES,
  ...CONDITION_ENTRIES,
];

export const DEFINITIONS: Readonly<Record<string, Schema>> =
  Object.fromEntries(ENTRIES);
