import type { LabelProblem } from './vault-errors.ts';

export const MIN_LABEL_LENGTH = 1;
export const MAX_LABEL_LENGTH = 60;

export type LabelCheck =
  | { readonly isValid: true; readonly label: string }
  | { readonly isValid: false; readonly problem: LabelProblem };

const NON_PRINTABLE = /\p{C}/u;

/** `existingLabels` must already exclude the certificate being renamed. */
export function validateLabel(
  raw: string,
  existingLabels: readonly string[],
): LabelCheck {
  const label = raw.trim();
  const length = Array.from(label).length;
  const isFormatOk =
    length >= MIN_LABEL_LENGTH &&
    length <= MAX_LABEL_LENGTH &&
    !NON_PRINTABLE.test(label);
  if (!isFormatOk) return { isValid: false, problem: 'format' };
  const lowered = label.toLowerCase();
  if (existingLabels.some((other) => other.toLowerCase() === lowered)) {
    return { isValid: false, problem: 'collision' };
  }
  return { isValid: true, label };
}
