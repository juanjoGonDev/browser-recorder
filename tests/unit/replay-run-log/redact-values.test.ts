import { describe, expect, it } from 'vitest';

import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  collectTypedValues,
  redactValues,
  redactValuesIgnoringCase,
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
    expect(redactValues('could not type hunter2 here', ['hunter2'])).toBe(
      'could not type [redacted] here',
    );
  });

  it('keeps a value shorter than four characters', () => {
    expect(redactValues('typed abc here', ['abc'])).toBe('typed abc here');
    expect(redactValues('typed abcd here', ['abcd'])).toBe(
      'typed [redacted] here',
    );
  });

  it('replaces every occurrence and the longer value first', () => {
    expect(
      redactValues('pass1234 and pass1234567 and pass1234', [
        'pass1234',
        'pass1234567',
      ]),
    ).toBe('[redacted] and [redacted] and [redacted]');
  });

  it('leaves text without a value untouched', () => {
    expect(redactValues('Timeout 30000ms exceeded', ['hunter2'])).toBe(
      'Timeout 30000ms exceeded',
    );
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

  it('collects nothing from a dismissed prompt or an empty fill', () => {
    const events: RecordingEvent[] = [
      { ...BASE, kind: 'fill', target: TARGET, value: '', isSensitive: false },
      {
        ...BASE,
        kind: 'dialog',
        dialogType: 'alert',
        message: 'hi',
        action: 'dismiss',
        promptText: null,
      },
    ];
    expect(collectTypedValues(events)).toStrictEqual([]);
  });

  it('also collects each line and the percent-encoded form of a typed value', () => {
    const events: RecordingEvent[] = [
      {
        ...BASE,
        kind: 'fill',
        target: TARGET,
        value: 'one a\r\ntwo',
        isSensitive: false,
      },
    ];
    expect(collectTypedValues(events)).toStrictEqual([
      'one a\r\ntwo',
      'one a',
      'two',
      'one%20a',
    ]);
  });

  it('blanks a value whatever its case and treats its text literally', () => {
    expect(
      redactValuesIgnoringCase('go HTTPS://Site.Test/a and a.b*c', [
        'https://site.test',
        'a.b*c',
      ]),
    ).toBe('go [redacted]/a and [redacted]');
    expect(redactValuesIgnoringCase('axbxc', ['a.b*c'])).toBe('axbxc');
  });
});
