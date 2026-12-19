import { describe, expect, it } from 'vitest';

import {
  MAX_PLACEHOLDERS,
  MAX_TEMPLATE_LENGTH,
} from '../../../src/shared/domain/recording-inputs.ts';
import {
  parseTemplate,
  placeholdersOf,
  templateOrigin,
} from '../../../src/shared/domain/text-template.ts';

function partsOf(text: string) {
  const parsed = parseTemplate(text);
  if (parsed.kind !== 'parsed') throw new Error(parsed.reason);
  return parsed.parts;
}

function reasonOf(text: string): string {
  const parsed = parseTemplate(text);
  return parsed.kind === 'invalid' ? parsed.reason : 'parsed';
}

describe('src/shared/domain/text-template.ts', () => {
  it('splits text and placeholders with and without a format', () => {
    expect(partsOf('{people} people from {from|d MMMM yyyy}')).toEqual([
      { kind: 'placeholder', name: 'people' },
      { kind: 'text', text: ' people from ' },
      { kind: 'placeholder', name: 'from', format: 'd MMMM yyyy' },
    ]);
  });

  it('reads doubled braces as literal braces', () => {
    expect(partsOf('{{x}} = {{{x}}}')).toEqual([
      { kind: 'text', text: '{x} = {' },
      { kind: 'placeholder', name: 'x' },
      { kind: 'text', text: '}' },
    ]);
  });

  it('keeps a template that only escapes braces as one text part', () => {
    expect(partsOf('a {{b}} c')).toEqual([{ kind: 'text', text: 'a {b} c' }]);
    expect(placeholdersOf(partsOf('a {{b}} c'))).toEqual([]);
  });

  it('lists the placeholders in order', () => {
    const names = placeholdersOf(partsOf('{a}-{b|iso}-{a}')).map(
      (placeholder) => placeholder.name,
    );
    expect(names).toEqual(['a', 'b', 'a']);
  });

  it.each([
    ['an unclosed placeholder', 'from {from', /unclosed/u],
    ['a lone closing brace', 'a } b', /closing brace/u],
    ['a bad name', 'hi {1st}', /name/u],
    ['an empty placeholder', 'hi {}', /name/u],
    ['an unknown format', '{from|yyyy}', /format/u],
    ['a brace inside a placeholder', '{a{b}', /name/u],
  ])('refuses %s', (_title, text, reason) => {
    expect(reasonOf(text)).toMatch(reason);
  });

  it('refuses more placeholders than the limit', () => {
    const atLimit = '{a}'.repeat(MAX_PLACEHOLDERS);
    expect(reasonOf(atLimit)).toBe('parsed');
    expect(reasonOf(`${atLimit}{a}`)).toMatch(/at most 10 placeholders/u);
  });

  it('refuses text longer than the limit', () => {
    expect(reasonOf('a'.repeat(MAX_TEMPLATE_LENGTH))).toBe('parsed');
    expect(reasonOf('a'.repeat(MAX_TEMPLATE_LENGTH + 1))).toMatch(/2000/u);
  });

  describe('URL origin', () => {
    it.each([
      [
        'https://clinic.example/slots?service={service}',
        'https://clinic.example',
      ],
      ['http://localhost:8080/{path}', 'http://localhost:8080'],
      ['https://a.test?q={q}', 'https://a.test'],
      ['https://a.test/fixed', 'https://a.test'],
    ])('keeps the literal origin of %s', (text, origin) => {
      expect(templateOrigin(partsOf(text))).toBe(origin);
    });

    it.each([
      ['a placeholder in the host', 'https://{site}/book'],
      ['a placeholder after the host', 'https://clinic.example{path}'],
      ['a placeholder in the scheme', '{scheme}://clinic.example/'],
      ['a non-web scheme', 'file:///tmp/{name}'],
      ['a javascript URL', 'javascript:alert({x})'],
      ['a host and no delimiter', 'https://a.test'],
    ])('has no origin with %s', (_title, text) => {
      expect(templateOrigin(partsOf(text))).toBeNull();
    });
  });
});
