import { INPUT_NAME_PATTERN } from '../../shared/domain/recording-inputs.ts';

const REFERENCE = /^\{([^{}]+)\}$/u;

/** A value that names an input: `{from}`. */
export function referenceText(name: string): string {
  return `{${name}}`;
}

/** The input a typed value names, or `null` when it is a literal. */
export function readReference(text: string): string | null {
  const [, name = ''] = REFERENCE.exec(text.trim()) ?? [];
  return INPUT_NAME_PATTERN.test(name) ? name : null;
}
