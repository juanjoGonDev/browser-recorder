import { describe, expect, it } from 'vitest';

import { viewRecording } from '../../../src/mcp-server/domain/recording-view.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  clickAt,
  passwordFill,
  recordingWith,
  repeatUntilVisible,
  visibleIf,
} from '../../support/tui-fixtures.ts';

const REVISION = '9f2c4e1a7b3d5e60';

function search(offsetMs: number, text: string): RecordingEvent {
  return {
    kind: 'fill',
    offsetMs,
    pageId: 'page1',
    target: {
      locator: { kind: 'label', text: 'Search' },
      nth: null,
      framePath: [],
      description: 'Search',
    },
    value: text,
    isSensitive: false,
  };
}

function gotoTo(offsetMs: number, url: string): RecordingEvent {
  return { kind: 'goto', offsetMs, pageId: 'page1', url };
}

function viewOf(
  events: readonly RecordingEvent[],
  extra: Partial<Recording> = {},
) {
  const result = viewRecording(
    { ...recordingWith(events), ...extra },
    REVISION,
  );
  if (result.kind !== 'view') throw new Error('Expected a view.');
  return result.view;
}

describe('src/mcp-server/domain/recording-view.ts', () => {
  it('carries the header and numbers every step in run order', () => {
    const view = viewOf(
      [
        clickAt(0, 'Open'),
        visibleIf(100, [clickAt(200, 'Yes')], [clickAt(300, 'No')]),
        repeatUntilVisible(400, [clickAt(500, 'Next')]),
      ],
      {
        schemaVersion: 3,
        startUrl: 'https://shop.test/start?token=abc',
        inputs: [
          { name: 'pin', type: 'string', isRequired: true, isSensitive: true },
        ],
      },
    );

    expect(view).toMatchObject({
      slug: 'checkout-flow',
      name: 'Checkout flow',
      revision: REVISION,
      schemaVersion: 3,
      startUrl: 'https://shop.test/start',
      durationMs: 60_000,
      inputs: [{ name: 'pin', type: 'string', isRequired: true }],
    });
    const events = view.events as readonly {
      index: number;
      kind: string;
      then?: { index: number }[];
      else?: { index: number }[];
      body?: { index: number }[];
    }[];
    expect(events.map((event) => [event.index, event.kind])).toStrictEqual([
      [0, 'click'],
      [1, 'if'],
      [4, 'repeat'],
    ]);
    expect(events[1].then?.map((event) => event.index)).toStrictEqual([2]);
    expect(events[1].else?.map((event) => event.index)).toStrictEqual([3]);
    expect(events[2].body?.map((event) => event.index)).toStrictEqual([5]);
  });

  it('masks the value of a sensitive fill and shows a search text', () => {
    const view = viewOf([
      clickAt(0, 'Open'),
      search(1, 'flights to Rome'),
      passwordFill(2, 'hunter2'),
    ]);

    const [, searchFill, passwordField] = view.events as readonly {
      value: unknown;
    }[];
    expect(searchFill.value).toBe('flights to Rome');
    expect(passwordField.value).toStrictEqual({ masked: '2/value' });
    expect(JSON.stringify(view)).not.toContain('hunter2');
  });

  it('masks a sensitive template and keeps a sensitive input source', () => {
    const fill = passwordFill(0, '');
    if (fill.kind !== 'fill') throw new Error('Expected a fill.');
    const view = viewOf([
      { ...fill, value: { kind: 'template', text: 'tpl-secret-{pin}' } },
      { ...fill, value: { kind: 'input', name: 'pin' } },
    ]);

    const [template, input] = view.events as readonly { value: unknown }[];
    expect(template.value).toStrictEqual({ masked: '0/value' });
    expect(input.value).toStrictEqual({ kind: 'input', name: 'pin' });
    expect(JSON.stringify(view)).not.toContain('tpl-secret');
  });

  it('masks a URL with a query or a fragment and keeps a clean one', () => {
    const view = viewOf([
      gotoTo(0, 'https://site.example/a?token=abc'),
      gotoTo(1, 'https://site.example/b#access_token=zzz'),
      gotoTo(2, 'https://site.example/c'),
      {
        kind: 'goto',
        offsetMs: 3,
        pageId: 'page1',
        url: { kind: 'template', text: 'https://site.example/d?q={pin}' },
      },
      {
        kind: 'wait-for-url',
        offsetMs: 4,
        pageId: 'page1',
        url: 'https://site.example/e?x=1',
      },
      {
        kind: 'page-opened',
        offsetMs: 5,
        pageId: 'page2',
        openerPageId: 'page1',
        cause: 'action',
        url: 'https://site.example/f?x=1',
      },
    ]);

    const urls = (view.events as readonly { url: unknown }[]).map(
      (event) => event.url,
    );
    expect(urls).toStrictEqual([
      { masked: '0/url', preview: 'https://site.example/a' },
      { masked: '1/url', preview: 'https://site.example/b' },
      'https://site.example/c',
      { kind: 'template', text: 'https://site.example/d?q={pin}' },
      { masked: '4/url', preview: 'https://site.example/e' },
      { masked: '5/url', preview: 'https://site.example/f' },
    ]);
    expect(JSON.stringify(view)).not.toMatch(/token=abc|access_token|zzz|x=1/u);
  });

  it('masks another string that repeats a sensitive typed value', () => {
    const view = viewOf([
      passwordFill(0, 'hunter2'),
      clickAt(1, 'Show hunter2 again'),
    ]);

    const [, click] = view.events as readonly {
      kind: string;
      target: { description: unknown };
    }[];
    expect(click.kind).toBe('click');
    expect(click.target.description).toStrictEqual({
      masked: '1/target/description',
    });
    expect(JSON.stringify(view)).not.toContain('hunter2');
  });

  it('never masks the structure of a step, whatever the password is', () => {
    const view = viewOf([passwordFill(0, 'page1'), clickAt(1, 'Open')]);

    const [, click] = view.events as readonly {
      kind: unknown;
      pageId: unknown;
    }[];
    expect(click).toMatchObject({ kind: 'click', pageId: 'page1' });
  });

  it('refuses a recording of more than 2000 steps', () => {
    const steps = Array.from({ length: 2001 }, (_, index) =>
      clickAt(index, 'x'),
    );

    expect(viewRecording(recordingWith(steps), REVISION)).toStrictEqual({
      kind: 'too-large',
    });
    const allowed = steps.slice(0, 2000);
    expect(viewRecording(recordingWith(allowed), REVISION).kind).toBe('view');
  });

  it('refuses a view of more than 900 KiB of JSON', () => {
    const wide = clickAt(0, 'x'.repeat(100_000));
    const many = Array.from({ length: 10 }, () => wide);

    expect(viewRecording(recordingWith(many), REVISION)).toStrictEqual({
      kind: 'too-large',
    });
  });
});
