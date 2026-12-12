import type {
  DateValue,
  NumberValue,
  TextValue,
} from '../../shared/domain/condition.ts';
import type {
  FillValue,
  InputSource,
  UrlValue,
} from '../../shared/domain/recording-inputs.ts';
import {
  parseTemplate,
  placeholdersOf,
  templateOrigin,
  type TemplatePart,
} from '../../shared/domain/text-template.ts';
import { jsNumber, jsString } from './js-literal.ts';

/** One part of runtime text: a literal, or an input and how to write it. */
function renderPart(part: TemplatePart | InputSource): string {
  if (part.kind === 'text') return jsString(part.text);
  const fields = [
    `name: ${jsString(part.name)}`,
    ...(part.format === undefined ? [] : [`format: ${jsString(part.format)}`]),
    ...(part.kind === 'input' && part.language !== undefined
      ? [`language: ${jsString(part.language)}`]
      : []),
  ];
  return `{ ${fields.join(', ')} }`;
}

function renderParts(parts: readonly (TemplatePart | InputSource)[]): string {
  return `[${parts.map(renderPart).join(', ')}]`;
}

/** A whole input as the one part the runtime writes out. */
export function renderInputSource(source: InputSource): string {
  return renderPart(source);
}

// Only `{{` and `}}`: the text it stands for, which needs no runtime.
function literalOf(parts: readonly TemplatePart[]): string | null {
  if (placeholdersOf(parts).length > 0) return null;
  return jsString(
    parts.map((part) => (part.kind === 'text' ? part.text : '')).join(''),
  );
}

// The parser has checked every template already; one that is not valid here
// was never loaded through it, and is refused rather than generated.
function partsOf(text: string): readonly TemplatePart[] {
  const parsed = parseTemplate(text);
  if (parsed.kind === 'invalid') {
    throw new Error(`Invalid template: ${parsed.reason}`);
  }
  return parsed.parts;
}

/**
 * The expression a fill types. Inputs are values the runtime holds, so a
 * supplied value is data and never source code.
 */
export function renderFillValue(value: FillValue): string {
  if (typeof value === 'string') return jsString(value);
  if (value.kind === 'input') return `rt.text(${renderParts([value])})`;
  const parts = partsOf(value.text);
  return literalOf(parts) ?? `rt.text(${renderParts(parts)})`;
}

/** A goto's address; a template carries the origin it must keep. */
export function renderUrlValue(url: UrlValue): string {
  if (typeof url === 'string') return jsString(url);
  const parts = partsOf(url.text);
  const literal = literalOf(parts);
  if (literal !== null) return literal;
  const origin = templateOrigin(parts);
  if (origin === null) {
    throw new Error('A URL template must write out its origin');
  }
  return `rt.url(${jsString(origin)}, ${renderParts(parts)})`;
}

function renderInput(name: string): string {
  return `rt.input(${jsString(name)})`;
}

function numberExpression(value: number): string {
  return `Number(${jsString(jsNumber(value))})`;
}

export function renderTextValue(value: TextValue): string {
  return value.kind === 'input'
    ? renderInput(value.name)
    : jsString(value.text);
}

export function renderNumberValue(value: NumberValue): string {
  return value.kind === 'input'
    ? renderInput(value.name)
    : numberExpression(value.number);
}

/** A resolved date input is an absolute day. */
export function renderDayValue(value: DateValue): string {
  if (value.kind === 'input') {
    return `{ kind: "absolute", date: ${renderInput(value.name)} }`;
  }
  return value.kind === 'absolute'
    ? `{ kind: "absolute", date: ${jsString(value.date)} }`
    : `{ kind: "relative", days: ${numberExpression(value.days)} }`;
}

export function renderInputIsTrue(name: string): string {
  return `(${renderInput(name)} === true)`;
}
