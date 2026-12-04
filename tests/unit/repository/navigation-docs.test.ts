import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(import.meta.dirname, '..', '..', '..');

// Prettier wraps prose, so phrases are matched across line breaks.
function flatDoc(name: string): string {
  return readFileSync(path.join(ROOT, name), 'utf8').replace(/\s+/gu, ' ');
}

describe('README.md navigation capture', () => {
  const readme = flatDoc('README.md');

  it('records a navigation the page starts as wait-for-url at any delay', () => {
    expect(readme).toMatch(
      /navigation the page itself starts[^.]*is a `wait-for-url` step however long after/iu,
    );
  });

  it('records a page-initiated reload or same URL only after an action', () => {
    expect(readme).toMatch(
      /page-initiated reload or navigation to the same URL[^.]*only when you acted since the page's previous navigation/iu,
    );
  });

  it('describes the time-window fallback for a page that gives no signal', () => {
    expect(readme).toMatch(
      /page gives no signal[^.]*within 1 s of an action or 1\.5 s of a redirect[^.]*`wait-for-url`/iu,
    );
  });

  it('keeps goto and reload for navigations the browser starts', () => {
    expect(readme).toMatch(
      /navigation the browser starts \(typed URL, `goto`, reload from the browser\)[^.]*`goto` or `reload`/iu,
    );
  });

  it('warns that every recorded cross-origin hop must recur on replay', () => {
    expect(readme).toMatch(
      /each recorded cross-origin hop must recur on replay, or its step fails after 30 s/iu,
    );
    expect(readme).toMatch(/merge only within one origin/iu);
  });
});
