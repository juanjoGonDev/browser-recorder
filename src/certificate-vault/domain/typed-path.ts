const WINDOWS = 'win32';
const QUOTES = new Set(['"', "'"]);

function stripQuotes(text: string): { text: string; wasQuoted: boolean } {
  const first = text.at(0);
  const isQuoted =
    text.length >= 2 &&
    first !== undefined &&
    QUOTES.has(first) &&
    text.at(-1) === first;
  return isQuoted
    ? { text: text.slice(1, -1), wasQuoted: true }
    : { text, wasQuoted: false };
}

function expandTilde(text: string, home: string, platform: string): string {
  const separators = platform === WINDOWS ? ['/', '\\'] : ['/'];
  const rest = text.slice(1);
  const isHomeForm =
    text.startsWith('~') &&
    (rest === '' || separators.includes(rest.charAt(0)));
  if (!isHomeForm) return text;
  return `${home.replace(/[\\/]+$/u, '')}${rest}`;
}

/** Pure: undoes what a terminal adds when a file is dragged into it. */
export function normalizeTypedPath(
  text: string,
  home: string,
  platform: string,
): string {
  const { text: unquoted, wasQuoted } = stripQuotes(text.trim());
  const expanded = expandTilde(unquoted, home, platform);
  const isEscaped = platform !== WINDOWS && !wasQuoted;
  return isEscaped ? expanded.replace(/\\(.)/gu, '$1') : expanded;
}
