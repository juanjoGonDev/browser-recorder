import type { RecordingEvent } from './recording-event.ts';
import { parseTemplate, placeholdersOf } from './text-template.ts';

/** The lists a step holds other steps in; they belong to those steps. */
const CHILD_LISTS: ReadonlySet<string> = new Set(['then', 'else', 'body']);

type Node = Readonly<Record<string, unknown>>;

function templateNames(text: unknown): string[] {
  if (typeof text !== 'string') return [];
  const parsed = parseTemplate(text);
  return parsed.kind === 'parsed'
    ? placeholdersOf(parsed.parts).map((part) => part.name)
    : [];
}

function ownNames(node: Node): string[] {
  if (node['kind'] === 'template') return templateNames(node['text']);
  const isReference =
    node['kind'] === 'input' || node['kind'] === 'input-is-true';
  return isReference && typeof node['name'] === 'string' ? [node['name']] : [];
}

function namesIn(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(namesIn);
  if (typeof value !== 'object' || value === null) return [];
  const node = value as Node;
  return [...ownNames(node), ...Object.values(node).flatMap(namesIn)];
}

/**
 * The inputs one step uses, in the order the step holds them: a bound value,
 * a template, or a condition. The steps inside it are its own business.
 */
export function inputNamesUsed(event: RecordingEvent): readonly string[] {
  const own = Object.entries(event).filter(([key]) => !CHILD_LISTS.has(key));
  return namesIn(Object.fromEntries(own));
}
