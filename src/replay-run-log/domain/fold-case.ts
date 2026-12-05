/** Letters the case folding of a regex equates with another lowercase one. */
const FOLDED_LETTERS: Readonly<Record<string, string>> = { ſ: 's', ς: 'σ' };

const HIGH_SURROGATE_START = 0xd800;
const HIGH_SURROGATE_END = 0xdbff;
const LOW_SURROGATE_START = 0xdc00;
const LOW_SURROGATE_END = 0xdfff;
const ASCII_UPPER_A = 0x41;
const ASCII_UPPER_Z = 0x5a;
const ASCII_CASE_GAP = 0x20;
const ASCII_LIMIT = 0x80;

function isHighSurrogate(unit: number): boolean {
  return unit >= HIGH_SURROGATE_START && unit <= HIGH_SURROGATE_END;
}

function isLowSurrogate(unit: number): boolean {
  return unit >= LOW_SURROGATE_START && unit <= LOW_SURROGATE_END;
}

/**
 * A letter whose lowercase form has another length stays as it is, so a
 * position in the folded text is a position in the original one.
 */
function foldCharacter(character: string): string {
  const lower = character.toLowerCase();
  if (lower.length !== character.length) return character;
  return FOLDED_LETTERS[lower] ?? lower;
}

function foldedUnitsOf(first: number, next: number | undefined): string {
  const isPair =
    isHighSurrogate(first) && next !== undefined && isLowSurrogate(next);
  const character = isPair
    ? String.fromCharCode(first, next)
    : String.fromCharCode(first);
  return foldCharacter(character);
}

/**
 * Folds case code point by code point, with the same length as the text, as
 * UTF-16 code units. A lone surrogate stays as it is.
 */
export function foldToUnits(text: string): Uint16Array {
  const units = new Uint16Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    const unit = text.charCodeAt(index);
    if (unit < ASCII_LIMIT) {
      const isUpper = unit >= ASCII_UPPER_A && unit <= ASCII_UPPER_Z;
      units[index] = isUpper ? unit + ASCII_CASE_GAP : unit;
      continue;
    }
    const folded = foldedUnitsOf(unit, text.charCodeAt(index + 1) || undefined);
    for (let offset = 0; offset < folded.length; offset += 1) {
      units[index + offset] = folded.charCodeAt(offset);
    }
    if (folded.length === 2) index += 1;
  }
  return units;
}
