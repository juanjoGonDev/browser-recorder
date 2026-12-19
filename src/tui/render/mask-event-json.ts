interface TextRange {
  readonly start: number;
  readonly end: number;
}

function valueRange(source: string, start: number): TextRange | null {
  let quote = start;
  while (/\s/u.test(source[quote] ?? '')) quote += 1;
  if (source[quote] !== '"') return null;
  let end = quote + 1;
  while (end < source.length) {
    if (source[end] === '\\') {
      end += 2;
      continue;
    }
    if (source[end] === '"') return { start: quote + 1, end };
    end += 1;
  }
  return { start: quote + 1, end: source.length };
}

export function maskEventJson(source: string): string {
  const keys = /"(?:value|promptText|defaultValue)"\s*:/gu;
  let result = '';
  let copied = 0;
  let search = 0;
  while (search < source.length) {
    keys.lastIndex = search;
    const match = keys.exec(source);
    if (match === null) break;
    const start = match.index + match[0].length;
    const range = valueRange(source, start);
    search = start;
    if (range === null) continue;
    result += source.slice(copied, range.start);
    result += '*'.repeat(range.end - range.start);
    copied = range.end;
    search = range.end;
  }
  return result + source.slice(copied);
}
