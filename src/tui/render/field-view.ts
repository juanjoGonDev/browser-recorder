import type { TextField } from '../domain/app-state.ts';
import { viewField } from '../domain/text-input.ts';
import type { Style } from './ansi.ts';

export interface FieldSpec {
  readonly field: TextField;
  readonly width: number;
  readonly isFocused: boolean;
  /** Muted text shown while an unfocused field is empty. */
  readonly placeholder: string;
  /** Renders one bullet per typed character, so the value never shows. */
  readonly isMasked?: boolean;
}

/** Without color the cursor is a thin bar, so it stays visible under NO_COLOR. */
const PLAIN_CURSOR = '▏';

export function withCursor(text: string, cursor: number, style: Style): string {
  const before = text.slice(0, cursor);
  const under = text.slice(cursor, cursor + 1);
  const after = text.slice(cursor + 1);
  if (style.hasColor) return before + style.inverse(under || ' ') + after;
  return before + PLAIN_CURSOR + under + after;
}

const MASK_CHARACTER = '•';

/** The field as the screen may show it: a mask keeps one cell per character. */
function shownField(spec: FieldSpec): TextField {
  if (spec.isMasked !== true) return spec.field;
  const { value, cursor } = spec.field;
  return {
    value: Array.from(value, () => MASK_CHARACTER).join(''),
    cursor: Array.from(value.slice(0, cursor)).length,
  };
}

/** A single-line input as text: the visible slice, cursor shown when focused. */
export function renderField(spec: FieldSpec, style: Style): string {
  const field = shownField(spec);
  if (!spec.isFocused) {
    return field.value === ''
      ? style.muted(spec.placeholder)
      : viewField(field, spec.width).text;
  }
  const view = viewField(field, spec.width);
  return withCursor(view.text, view.cursor, style);
}
