import { DATE_FORMATS, type DateFormat } from './condition.ts';
import {
  INPUT_NAME_PATTERN,
  MAX_PLACEHOLDERS,
  MAX_TEMPLATE_LENGTH,
} from './recording-inputs.ts';

export interface Placeholder {
  readonly kind: 'placeholder';
  readonly name: string;
  readonly format?: DateFormat;
}

export type TemplatePart =
  { readonly kind: 'text'; readonly text: string } | Placeholder;

export type ParsedTemplate =
  | { readonly kind: 'parsed'; readonly parts: readonly TemplatePart[] }
  | { readonly kind: 'invalid'; readonly reason: string };

const OPEN = '{';
const CLOSE = '}';
const FORMAT_SEPARATOR = '|';
/**
 * Scheme, host and port, then the character that ends them: the origin is
 * whole before anything a value could change.
 */
const LITERAL_ORIGIN = /^(https?:\/\/[^/?#]+)[/?#]/iu;

class TemplateError extends Error {}

function placeholderOf(body: string): Placeholder {
  const [name = '', format, ...rest] = body.split(FORMAT_SEPARATOR);
  if (!INPUT_NAME_PATTERN.test(name) || rest.length > 0) {
    throw new TemplateError(`"{${body}}" does not hold an input name`);
  }
  if (format === undefined) return { kind: 'placeholder', name };
  const known = DATE_FORMATS.find((each) => each === format);
  if (known === undefined) {
    throw new TemplateError(
      `"${format}" is not a date format; use ${DATE_FORMATS.join(', ')}`,
    );
  }
  return { kind: 'placeholder', name, format: known };
}

/** The placeholder that opens at `at`, and where the text after it starts. */
function readPlaceholder(text: string, at: number): [Placeholder, number] {
  const end = text.indexOf(CLOSE, at + 1);
  if (end < 0) throw new TemplateError('a placeholder is unclosed');
  return [placeholderOf(text.slice(at + 1, end)), end + 1];
}

function pushText(parts: TemplatePart[], text: string): void {
  const last = parts.at(-1);
  if (last?.kind === 'text')
    parts[parts.length - 1] = { kind: 'text', text: last.text + text };
  else parts.push({ kind: 'text', text });
}

function scan(text: string): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let at = 0;
  while (at < text.length) {
    const character = text.charAt(at);
    const isEscape = text.charAt(at + 1) === character;
    if (character === OPEN && !isEscape) {
      const [placeholder, next] = readPlaceholder(text, at);
      parts.push(placeholder);
      at = next;
    } else if (character === CLOSE && !isEscape) {
      throw new TemplateError('a closing brace has no opening one; write }}');
    } else {
      pushText(parts, character);
      at += character === OPEN || character === CLOSE ? 2 : 1;
    }
  }
  return parts;
}

export function placeholdersOf(
  parts: readonly TemplatePart[],
): readonly Placeholder[] {
  return parts.filter((part) => part.kind === 'placeholder');
}

/**
 * Splits a template into text and placeholders. Values are never code: a
 * placeholder only names an input, and `{{` and `}}` write braces.
 */
export function parseTemplate(text: string): ParsedTemplate {
  if (text.length > MAX_TEMPLATE_LENGTH) {
    return {
      kind: 'invalid',
      reason: `a template holds at most ${String(MAX_TEMPLATE_LENGTH)} characters`,
    };
  }
  try {
    const parts = scan(text);
    if (placeholdersOf(parts).length > MAX_PLACEHOLDERS) {
      throw new TemplateError(
        `a template holds at most ${String(MAX_PLACEHOLDERS)} placeholders`,
      );
    }
    return { kind: 'parsed', parts };
  } catch (error) {
    if (!(error instanceof TemplateError)) throw error;
    return { kind: 'invalid', reason: error.message };
  }
}

function literalPrefix(parts: readonly TemplatePart[]): string {
  const first = parts.findIndex((part) => part.kind === 'placeholder');
  const literal = first < 0 ? parts : parts.slice(0, first);
  return literal
    .map((part) => (part.kind === 'text' ? part.text : ''))
    .join('');
}

/**
 * The origin a URL template always goes to, or `null` when a value could
 * change it: the scheme, host and port must be written out before the first
 * placeholder and end with `/`, `?` or `#`.
 */
export function templateOrigin(parts: readonly TemplatePart[]): string | null {
  const match = LITERAL_ORIGIN.exec(literalPrefix(parts));
  const origin = match?.[1];
  if (origin === undefined || !URL.canParse(origin)) return null;
  return new URL(origin).origin;
}

/** The origin of a URL template's text, `null` when it has none. */
export function originOfTemplate(text: string): string | null {
  const parsed = parseTemplate(text);
  return parsed.kind === 'parsed' ? templateOrigin(parsed.parts) : null;
}
