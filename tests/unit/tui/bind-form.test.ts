import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import {
  bindFormOf,
  bindRows,
  buildBinding,
  type BindableStep,
} from '../../../src/tui/domain/bind-form.ts';
import type { ValuesForm } from '../../../src/tui/domain/values-form-types.ts';
import { passwordFill } from '../../support/tui-fixtures.ts';

const FROM: InputDeclaration = {
  name: 'from',
  type: 'date',
  isRequired: false,
  default: { kind: 'relative', days: 1 },
};
const NAME: InputDeclaration = {
  name: 'who',
  type: 'string',
  isRequired: true,
};
const FLAG: InputDeclaration = {
  name: 'vip',
  type: 'boolean',
  isRequired: false,
  default: false,
};
const INPUTS = [FROM, NAME, FLAG];

type Fill = Extract<RecordingEvent, { kind: 'fill' }>;
type Goto = Extract<RecordingEvent, { kind: 'goto' }>;

const DATE_FILL: Fill = {
  kind: 'fill',
  offsetMs: 0,
  pageId: 'page1',
  target: {
    locator: { kind: 'label', text: 'Date' },
    nth: null,
    framePath: [],
    description: 'Date',
  },
  value: '15/01/2027',
  isSensitive: false,
};
const GOTO: Goto = {
  kind: 'goto',
  offsetMs: 0,
  pageId: 'page1',
  url: 'https://shop.test/',
};

function ids(event: Fill | Goto, form: ValuesForm): string[] {
  return bindRows(event, INPUTS)(form.values).map((row) => row.id);
}

function bound(
  event: Fill | Goto,
  values: Record<string, string>,
  inputs = INPUTS,
) {
  const form = bindFormOf(event, inputs);
  return buildBinding(event, inputs, { ...form.values, ...values });
}

function value(result: ReturnType<typeof bound>): unknown {
  if (!result.isValid) throw new Error(result.message);
  return result.value;
}

describe('src/tui/domain/bind-form.ts', () => {
  it('opens a literal fill on its text, offering only the inputs it can take', () => {
    const form = bindFormOf(DATE_FILL, INPUTS);
    expect(form.values).toMatchObject({
      source: 'literal',
      text: '15/01/2027',
    });
    expect(ids(DATE_FILL, form)).toEqual(['source', 'text']);
    const rows = bindRows(DATE_FILL, INPUTS)(form.values);
    expect(rows[0]?.options).toEqual(['literal', 'input', 'template']);
    const input = bindRows(
      DATE_FILL,
      INPUTS,
    )({ ...form.values, source: 'input' });
    expect(input.find((row) => row.id === 'input')?.options).toEqual([
      'from',
      'who',
    ]);
  });

  it('shows the format only for a date input, and the language for a long month', () => {
    const base = bindFormOf(DATE_FILL, INPUTS).values;
    const rowIds = (extra: Record<string, string>) =>
      bindRows(
        DATE_FILL,
        INPUTS,
      )({ ...base, source: 'input', ...extra }).map((row) => row.id);
    expect(rowIds({ input: 'who' })).toEqual(['source', 'input']);
    expect(rowIds({ input: 'from' })).toEqual(['source', 'input', 'format']);
    expect(rowIds({ input: 'from', format: 'd MMMM yyyy' })).toEqual([
      'source',
      'input',
      'format',
      'language',
    ]);
  });

  it('binds a date field to an input with a format', () => {
    expect(
      value(
        bound(DATE_FILL, {
          source: 'input',
          input: 'from',
          format: 'dd/MM/yyyy',
        }),
      ),
    ).toEqual({ kind: 'input', name: 'from', format: 'dd/MM/yyyy' });
    expect(
      value(
        bound(DATE_FILL, {
          source: 'input',
          input: 'from',
          format: 'd MMMM yyyy',
          language: 'es',
        }),
      ),
    ).toEqual({
      kind: 'input',
      name: 'from',
      format: 'd MMMM yyyy',
      language: 'es',
    });
    expect(value(bound(DATE_FILL, { source: 'input', input: 'who' }))).toEqual({
      kind: 'input',
      name: 'who',
    });
  });

  it('binds to a template and back to literal text', () => {
    expect(
      value(bound(DATE_FILL, { source: 'template', template: 'Ref {who}' })),
    ).toEqual({ kind: 'template', text: 'Ref {who}' });
    expect(value(bound(DATE_FILL, { source: 'literal', text: 'plain' }))).toBe(
      'plain',
    );
  });

  it('reads an existing binding back into the form', () => {
    const asInput: Fill = {
      ...DATE_FILL,
      value: { kind: 'input', name: 'from', format: 'dd/MM/yyyy' },
    };
    expect(bindFormOf(asInput, INPUTS).values).toMatchObject({
      source: 'input',
      input: 'from',
      format: 'dd/MM/yyyy',
    });
    const asTemplate: Fill = {
      ...DATE_FILL,
      value: { kind: 'template', text: 'a {who}' },
    };
    expect(bindFormOf(asTemplate, INPUTS).values).toMatchObject({
      source: 'template',
      template: 'a {who}',
    });
  });

  it('refuses what cannot be bound, with a message for the field', () => {
    const message = (
      values: Record<string, string>,
      event: BindableStep = DATE_FILL,
    ) => {
      const result = bound(event, values);
      if (result.isValid) throw new Error('accepted');
      return result.message;
    };
    expect(message({ source: 'input', input: '' })).toBe(
      'Input: pick an input.',
    );
    expect(message({ source: 'template', template: 'a {Bad}' })).toMatch(
      /^Template: /u,
    );
    expect(message({ source: 'template', template: '{who' })).toMatch(
      /^Template: /u,
    );
    expect(
      message({ source: 'template', template: 'http://{who}/x' }, GOTO),
    ).toMatch(/^Template: /u);
    expect(message({ source: 'literal', text: 'ftp://x' }, GOTO)).toMatch(
      /^URL: /u,
    );
  });

  it('never offers a sensitive fill a blank literal', () => {
    const secret = passwordFill(0, 'old') as Fill;
    const form = bindFormOf(secret, INPUTS);
    expect(form.values['text']).toBe('');
    expect(bindRows(secret, INPUTS)(form.values)[1]?.kind).toBe('secret');
    const result = buildBinding(secret, INPUTS, form.values);
    expect(result.isValid).toBe(false);
  });

  it('edits a goto as a literal URL or a template with a literal origin', () => {
    const rows = bindRows(GOTO, INPUTS)(bindFormOf(GOTO, INPUTS).values);
    expect(rows[0]?.options).toEqual(['literal', 'template']);
    expect(
      value(bound(GOTO, { source: 'literal', text: 'https://a.test/x' })),
    ).toBe('https://a.test/x');
    expect(
      value(
        bound(GOTO, {
          source: 'template',
          template: 'https://a.test/?d={from}',
        }),
      ),
    ).toEqual({ kind: 'template', text: 'https://a.test/?d={from}' });
  });
});
