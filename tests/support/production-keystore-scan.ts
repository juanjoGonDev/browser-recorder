const PRODUCTION_CALL =
  /createProduction(?:Deps|Services|ReplayCommandServices)\(/gu;
const KEY_STORE_PROPERTY = /(?:^|[{,\s])keyStore\s*[:,}]/u;
const IDENTIFIER = /^\(\s*([A-Za-z_$][\w$]*)\s*\)$/u;
const COMMENTS = /\/\*[\s\S]*?\*\/|\/\/[^\n]*/gu;

/** The text of the balanced group that opens at `open`. */
function groupAt(source: string, open: number): string {
  const closers: Record<string, string> = { '(': ')', '{': '}' };
  const opener = source.charAt(open);
  const closer = closers[opener] ?? '';
  let depth = 0;
  for (let index = open; index < source.length; index += 1) {
    if (source[index] === opener) depth += 1;
    if (source[index] === closer) depth -= 1;
    if (depth === 0) return source.slice(open, index + 1);
  }
  return source.slice(open);
}

function hasKeyStore(text: string): boolean {
  return KEY_STORE_PROPERTY.test(text);
}

/** Every `id = { ... }` (or `id: Type = { ... }`) initializer in the file. */
function initializersOf(source: string, id: string): string[] {
  const assignment = new RegExp(
    `\\b${id}\\b(?:\\s*:[^=;]+)?\\s*=\\s*\\{`,
    'gu',
  );
  return [...source.matchAll(assignment)].map((match) =>
    groupAt(source, match.index + match[0].length - 1),
  );
}

function isSafeCall(source: string, open: number): boolean {
  const text = groupAt(source, open);
  if (text.startsWith('({')) return hasKeyStore(text);
  const id = IDENTIFIER.exec(text)?.[1];
  if (id === undefined) return false;
  const initializers = initializersOf(source, id);
  return initializers.length > 0 && initializers.every(hasKeyStore);
}

/**
 * The production composition calls in a test file that do not inject a key
 * store: each call is judged on its own arguments, never on the rest of the
 * file, and comments do not count.
 */
export function callsWithoutMemoryKeyStore(source: string): string[] {
  const code = source.replaceAll(COMMENTS, '');
  return [...code.matchAll(PRODUCTION_CALL)].flatMap((match) => {
    const open = match.index + match[0].length - 1;
    return isSafeCall(code, open) ? [] : [match[0]];
  });
}

export function countProductionCalls(source: string): number {
  return [...source.replaceAll(COMMENTS, '').matchAll(PRODUCTION_CALL)].length;
}
