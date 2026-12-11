import { describe, expect, it } from 'vitest';

import {
  hiderOf,
  maskedFields,
  stepOrigins,
} from '../../../src/mcp-server/domain/masked-fields.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import {
  fillOf,
  loginRecording,
  SECRET,
} from '../../support/secret-recording.ts';

describe('src/mcp-server/domain/masked-fields.ts', () => {
  it('lists the hidden values with their kind, step and origin', () => {
    const fields = maskedFields(loginRecording());

    expect(
      fields.map(({ key, kind, step, origin }) => ({
        key,
        kind,
        step,
        origin,
      })),
    ).toStrictEqual([
      { key: '0/url', kind: 'url', step: 0, origin: 'https://bank.test' },
      {
        key: '2/value',
        kind: 'fill-value',
        step: 2,
        origin: 'https://bank.test',
      },
      {
        key: '3/target/description',
        kind: 'text',
        step: 3,
        origin: 'https://bank.test',
      },
    ]);
    expect(fields.find((field) => field.kind === 'fill-value')?.value).toBe(
      SECRET,
    );
  });

  it('lists nothing for a recording without hidden values', () => {
    const plain = recordingOf([
      { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://a.test/' },
      fillOf('Name', 'ana'),
    ]);

    expect(maskedFields(plain)).toStrictEqual([]);
  });

  it('numbers steps inside branches in run order', () => {
    const base = loginRecording();
    const nested = {
      kind: 'repeat',
      offsetMs: 0,
      pageId: 'page1',
      until: {
        predicate: {
          kind: 'element',
          target: base.events[1],
          state: 'visible',
        },
        windowMs: 1,
      },
      maxIterations: 1,
      ifExhausted: 'continue',
      body: [base.events[2]],
    };
    const events = [base.events[0], nested];

    expect(stepOrigins(events)).toStrictEqual([
      'https://bank.test',
      'https://bank.test',
      'https://bank.test',
    ]);
  });

  it('follows each tab and reads a template origin', () => {
    const events = [
      {
        kind: 'goto',
        pageId: 'page1',
        url: { kind: 'template', text: 'https://a.test/x?q={q}' },
      },
      { kind: 'page-opened', pageId: 'page2', url: 'about:blank' },
      { kind: 'reload', pageId: 'page2' },
      { kind: 'reload', pageId: 'page1' },
    ];

    expect(stepOrigins(events)).toStrictEqual([
      'https://a.test',
      null,
      null,
      'https://a.test',
    ]);
  });

  it('reads garbage as no steps', () => {
    expect(stepOrigins('nope')).toStrictEqual([]);
    expect(stepOrigins([1, null])).toStrictEqual([]);
  });

  it('hides what a sensitive field holds wherever a text repeats it', () => {
    const hide = hiderOf(loginRecording());

    expect(hide(`click reveal ${SECRET} now`)).toBe(
      'click reveal [masked] now',
    );
    expect(hide('fill User')).toBe('fill User');
  });
});
