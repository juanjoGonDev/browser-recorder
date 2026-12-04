import { describe, expect, it } from 'vitest';

import { cleanLogText } from '../../../src/replay-run-log/domain/clean-log-text.ts';
import { collectTypedValues } from '../../../src/replay-run-log/domain/redact-values.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';

const TARGET = {
  locator: { kind: 'label', text: 'Field' },
  nth: null,
  framePath: [],
  description: 'Field',
} as const;

function typed(...values: string[]): readonly string[] {
  const events: RecordingEvent[] = values.map((value) => ({
    offsetMs: 0,
    pageId: 'page1',
    kind: 'fill',
    target: TARGET,
    value,
    isSensitive: false,
  }));
  return collectTypedValues(events);
}

describe('src/replay-run-log/domain/clean-log-text.ts', () => {
  it('reduces a URL whose scheme and host a typed value covers', () => {
    const text = 'callback https://site.test/cb?code=SECRET#frag';
    const cleaned = cleanLogText(text, typed('https://site.test'));
    expect(cleaned).toBe('callback [redacted]/cb');
  });

  it('drops credentials when a typed value equals the scheme', () => {
    const text = 'x https://user:pw@site.test/cb?code=SECRET';
    expect(cleanLogText(text, typed('https'))).toBe(
      'x [redacted]://site.test/cb',
    );
  });

  it('keeps blanking a typed value that holds a scheme separator', () => {
    expect(
      cleanLogText('fill failed for MyPass://word', typed('MyPass://word')),
    ).toBe('fill failed for [redacted]');
  });

  it('reduces a plain URL when no typed value touches it', () => {
    expect(
      cleanLogText('see http://shop.test/a?k=v#f', typed('unrelated')),
    ).toBe('see http://shop.test/a');
  });

  it('blanks the browser path encoding of a typed value', () => {
    const url = 'https://shop.test/search/C++%20tutorial';
    expect(cleanLogText(url, typed('C++ tutorial'))).toBe(
      'https://shop.test/search/[redacted]',
    );
  });

  it('blanks a typed value whose path encoding keeps the at sign', () => {
    const url = new URL('https://shop.test/u/john doe@x.com').href;
    expect(cleanLogText(url, typed('john doe@x.com'))).toBe(
      'https://shop.test/u/[redacted]',
    );
  });

  it('blanks only the host label a typed value equals', () => {
    expect(cleanLogText('https://mail.example.test/inbox', typed('mail'))).toBe(
      'https://[redacted].example.test/inbox',
    );
    expect(cleanLogText('https://shop.test/search/x?q=1', typed('shop'))).toBe(
      'https://[redacted].test/search/x',
    );
  });

  it('survives a typed value with a lone surrogate', () => {
    expect(cleanLogText('typed abc\uD83D here', typed('abc\uD83D'))).toBe(
      'typed [redacted] here',
    );
  });
});
