import type { Locator } from '../../shared/domain/locator.ts';

const MAX_LOCATOR_TEXT = 500;
const TEXT_KINDS: readonly string[] = ['label', 'placeholder', 'text'];

type Fields = Readonly<Record<string, unknown>>;

/** An argument the client got wrong; the message is safe to send back. */
export class InvalidLocator extends Error {}

function textField(fields: Fields, key: string): string {
  const value = fields[key];
  if (
    typeof value !== 'string' ||
    value === '' ||
    value.length > MAX_LOCATOR_TEXT
  ) {
    throw new InvalidLocator(
      `"scope.${key}" must be a text of at most ${String(MAX_LOCATOR_TEXT)} characters.`,
    );
  }
  return value;
}

function onlyKeys(fields: Fields, keys: readonly string[]): void {
  const unknown = Object.keys(fields).find((key) => !keys.includes(key));
  if (unknown !== undefined) {
    throw new InvalidLocator(
      `Unknown "scope" field "${unknown.slice(0, 40)}".`,
    );
  }
}

/**
 * A locator the client sends as data, never as code: one of the kinds a
 * recording stores, with only the fields of that kind.
 */
export function readLocator(value: unknown): Locator {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new InvalidLocator('"scope" must be a locator object.');
  }
  const fields = value as Fields;
  const { kind } = fields;
  if (kind === 'test-id') {
    onlyKeys(fields, ['kind', 'testId']);
    return { kind, testId: textField(fields, 'testId') };
  }
  if (kind === 'role') {
    onlyKeys(fields, ['kind', 'role', 'name']);
    return {
      kind,
      role: textField(fields, 'role'),
      name: textField(fields, 'name'),
    };
  }
  if (kind === 'css') {
    onlyKeys(fields, ['kind', 'selector']);
    return { kind, selector: textField(fields, 'selector') };
  }
  if (typeof kind === 'string' && TEXT_KINDS.includes(kind)) {
    onlyKeys(fields, ['kind', 'text']);
    return { kind: kind as 'label', text: textField(fields, 'text') };
  }
  throw new InvalidLocator(
    '"scope.kind" must be test-id, role, label, placeholder, text or css.',
  );
}
