const LINE_SEPARATOR = new RegExp(String.raw`\u2028`, 'gu');
const PARAGRAPH_SEPARATOR = new RegExp(String.raw`\u2029`, 'gu');
const LESS_THAN = /</gu;
const GREATER_THAN = />/gu;
const SLASH = /\//gu;

/**
 * The only way a recorded string reaches generated code. `JSON.stringify`
 * escapes quotes, backslashes and control characters, but leaves U+2028 and
 * U+2029 raw; both end a line in older engines, so they are escaped too. Lone
 * surrogates come out escaped as well, so the literal is always well formed.
 * Angle brackets and slashes are escaped so no value can close a script tag.
 */
export function jsString(value: string): string {
  return jsJson(value);
}

/** Recorded data as a JSON literal, with the same escaping as `jsString`. */
export function jsJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(LINE_SEPARATOR, String.raw`\u2028`)
    .replace(PARAGRAPH_SEPARATOR, String.raw`\u2029`)
    .replace(LESS_THAN, String.raw`\u003C`)
    .replace(GREATER_THAN, String.raw`\u003E`)
    .replace(SLASH, String.raw`\u002F`);
}

export function jsStringArray(values: readonly string[]): string {
  return `[${values.map(jsString).join(', ')}]`;
}

/** Offsets and coordinates; `NaN` would print as an identifier, not data. */
export function jsNumber(value: number): string {
  if (!Number.isFinite(value)) {
    throw new RangeError(`Expected a finite number, received ${value}`);
  }
  return JSON.stringify(value);
}

/** A recorded flag: anything but a real boolean is refused, never printed. */
export function jsBoolean(isOn: boolean, name: string): string {
  if (typeof isOn !== 'boolean') {
    throw new TypeError(`Expected ${name} to be a boolean`);
  }
  return isOn ? 'true' : 'false';
}
