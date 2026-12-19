import { describe, expect, it } from 'vitest';

import {
  renderDayValue,
  renderFillValue,
  renderInputIsTrue,
  renderNumberValue,
  renderTextValue,
  renderUrlValue,
} from '../../../src/script-generation/domain/render-value.ts';

describe('src/script-generation/domain/render-value.ts', () => {
  it('keeps recorded text a string literal, braces and quotes included', () => {
    expect(renderFillValue('a {b} "c"')).toBe(String.raw`"a {b} \"c\""`);
    expect(renderUrlValue('https://x.test/{y}')).toBe(
      String.raw`"https:\u002F\u002Fx.test\u002F{y}"`,
    );
  });

  it('renders a whole input as the runtime text of one part', () => {
    expect(
      renderFillValue({
        kind: 'input',
        name: 'from',
        format: 'd MMMM yyyy',
        language: 'es',
      }),
    ).toBe(
      'rt.text([{ name: "from", format: "d MMMM yyyy", language: "es" }])',
    );
    expect(renderFillValue({ kind: 'input', name: 'people' })).toBe(
      'rt.text([{ name: "people" }])',
    );
  });

  it('renders a template as literal parts and named placeholders', () => {
    expect(
      renderFillValue({ kind: 'template', text: '{people} from {from|iso}!' }),
    ).toBe(
      'rt.text([{ name: "people" }, " from ", { name: "from", format: "iso" }, "!"])',
    );
  });

  it('keeps a hostile literal part data, never code', () => {
    const hostile = '"); process.exit(1); (" ';
    expect(renderFillValue({ kind: 'template', text: `${hostile}{a}` })).toBe(
      `rt.text([${JSON.stringify(hostile).replace(' ', '\\u2028')}, { name: "a" }])`,
    );
  });

  it('renders a URL template with the origin it must keep', () => {
    expect(
      renderUrlValue({
        kind: 'template',
        text: 'https://clinic.example/slots?service={service}',
      }),
    ).toBe(
      String.raw`rt.url("https:\u002F\u002Fclinic.example", ["https:\u002F\u002Fclinic.example\u002Fslots?service=", { name: "service" }])`,
    );
  });

  it('refuses a URL template without a literal origin', () => {
    expect(() =>
      renderUrlValue({ kind: 'template', text: 'https://{host}/' }),
    ).toThrow(/origin/u);
  });

  it('renders compared values from a literal or an input', () => {
    expect(renderTextValue({ kind: 'literal', text: 'a"b' })).toBe(
      String.raw`"a\"b"`,
    );
    expect(renderTextValue({ kind: 'input', name: 'service' })).toBe(
      'rt.input("service")',
    );
    expect(renderNumberValue({ kind: 'literal', number: 2.5 })).toBe(
      'Number("2.5")',
    );
    expect(renderNumberValue({ kind: 'input', name: 'people' })).toBe(
      'rt.input("people")',
    );
  });

  it('renders days, an input one as the absolute day it resolved to', () => {
    expect(renderDayValue({ kind: 'absolute', date: '2027-01-05' })).toBe(
      '{ kind: "absolute", date: "2027-01-05" }',
    );
    expect(renderDayValue({ kind: 'relative', days: -2 })).toBe(
      '{ kind: "relative", days: Number("-2") }',
    );
    expect(renderDayValue({ kind: 'input', name: 'from' })).toBe(
      '{ kind: "absolute", date: rt.input("from") }',
    );
  });

  it('is true only for a boolean input that is true', () => {
    expect(renderInputIsTrue('book')).toBe('(rt.input("book") === true)');
  });
});
