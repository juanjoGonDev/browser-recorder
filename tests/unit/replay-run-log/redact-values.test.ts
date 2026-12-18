import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  collectTypedValues,
  createValueRedactor,
} from '../../../src/replay-run-log/domain/redact-values.ts';

const TARGET = {
  locator: { kind: 'label', text: 'Password' },
  nth: null,
  framePath: [],
  description: 'Password',
} as const;
const BASE = { offsetMs: 0, pageId: 'page1' } as const;

describe('src/replay-run-log/domain/redact-values.ts', () => {
  it('replaces a typed value of four characters or more', () => {
    expect(
      createValueRedactor(['hunter2']).blank('could not type hunter2 here'),
    ).toBe('could not type [redacted] here');
  });

  it('keeps a value shorter than four characters', () => {
    expect(createValueRedactor(['abc']).blank('typed abc here')).toBe(
      'typed abc here',
    );
    expect(createValueRedactor(['abcd']).blank('typed abcd here')).toBe(
      'typed [redacted] here',
    );
  });

  it('replaces every occurrence and the longer value first', () => {
    expect(
      createValueRedactor(['pass1234', 'pass1234567']).blank(
        'pass1234 and pass1234567 and pass1234',
      ),
    ).toBe('[redacted] and [redacted] and [redacted]');
  });

  it('leaves text without a value untouched', () => {
    expect(
      createValueRedactor(['hunter2']).blank('Timeout 30000ms exceeded'),
    ).toBe('Timeout 30000ms exceeded');
  });

  it('collects fill, prompt and select values from the recording', () => {
    const events: RecordingEvent[] = [
      {
        ...BASE,
        kind: 'fill',
        target: TARGET,
        value: 's3cret-Value',
        isSensitive: true,
      },
      {
        ...BASE,
        kind: 'select-option',
        target: TARGET,
        values: ['option-secret'],
      },
      {
        ...BASE,
        kind: 'dialog',
        dialogType: 'prompt',
        message: 'name?',
        defaultValue: '',
        ordinal: 1,
        action: 'accept',
        promptText: 'prompt-secret',
      },
      { ...BASE, kind: 'click', target: TARGET, button: 'left', modifiers: [] },
    ];
    expect(collectTypedValues(events)).toStrictEqual([
      's3cret-Value',
      'option-secret',
      'prompt-secret',
    ]);
  });

  it('collects the literal text of a template fill, not its placeholders', () => {
    const fill = (text: string): RecordingEvent => ({
      ...BASE,
      kind: 'fill',
      target: TARGET,
      value: { kind: 'template', text },
      isSensitive: true,
    });
    expect(collectTypedValues([fill('private-password')])).toStrictEqual([
      'private-password',
    ]);
    expect(collectTypedValues([fill('pass{pin}word{suffix}')])).toStrictEqual([
      'pass',
      'word',
    ]);
    expect(collectTypedValues([fill('{pin}')])).toStrictEqual([]);
  });

  it('collects nothing from a dismissed prompt or an empty fill', () => {
    const events: RecordingEvent[] = [
      { ...BASE, kind: 'fill', target: TARGET, value: '', isSensitive: false },
      {
        ...BASE,
        kind: 'dialog',
        dialogType: 'alert',
        message: 'hi',
        defaultValue: '',
        ordinal: 1,
        action: 'dismiss',
        promptText: null,
      },
    ];
    expect(collectTypedValues(events)).toStrictEqual([]);
  });

  it('blanks each line and the percent-encoded form of a typed value', () => {
    const redact = createValueRedactor(['one a\r\ntwo2']);
    expect(redact.blank('x one a y')).toBe('x [redacted] y');
    expect(redact.blank('x one%20a y')).toBe('x [redacted] y');
    expect(redact.blank('x two2 y')).toBe('x [redacted] y');
  });

  it('blanks a value whatever its case and treats its text literally', () => {
    expect(
      createValueRedactor(['https://site.test', 'a.b*c']).blank(
        'go HTTPS://Site.Test/a and a.b*c',
      ),
    ).toBe('go [redacted]/a and [redacted]');
    expect(createValueRedactor(['a.b*c']).blank('axbxc')).toBe('axbxc');
  });

  it('blanks overlapping values as one and values touching the text edges', () => {
    const redact = createValueRedactor(['abcdef', 'defghi']);
    expect(redact.blank('abcdefghi')).toBe('[redacted]');
    expect(redact.blank('xx abcdef yy defghi')).toBe(
      'xx [redacted] yy [redacted]',
    );
    expect(redact.blank('abcdefzzz')).toBe('[redacted]zzz');
  });

  it('blanks a value longer than any regular expression could hold', () => {
    const value = `v${'é'.repeat(40_000)}`;
    expect(
      createValueRedactor([value]).blank(`a ${value.toUpperCase()} b`),
    ).toBe('a [redacted] b');
  });

  it('leaves text alone when no value is long enough', () => {
    const redact = createValueRedactor(['abc']);
    expect(redact.blank('abc abc')).toBe('abc abc');
  });

  it('keeps positions when a letter lowercases to a longer text', () => {
    expect(
      createValueRedactor(['hunter22-secret']).blank(
        'İİİİ hunter22-secret end',
      ),
    ).toBe('İİİİ [redacted] end');
  });

  it('equates the long s with s and the final sigma with sigma', () => {
    expect(createValueRedactor(['passwort-s']).blank('x PASSWORT-ſ y')).toBe(
      'x [redacted] y',
    );
    expect(createValueRedactor(['secret-σσ']).blank('x SECRET-ΣΣ y')).toBe(
      'x [redacted] y',
    );
    expect(createValueRedactor(['secret-σσ']).blank('x secret-σς y')).toBe(
      'x [redacted] y',
    );
  });
});
