import { describe, expect, it } from 'vitest';

import { diffSteps } from '../../../src/script-library/domain/step-diff.ts';
import { repeatUntilVisible } from '../../support/tui-fixtures.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';

const target = (description: string): Target => ({
  locator: { kind: 'text', text: description },
  nth: null,
  framePath: [],
  description,
});
const click = (description: string, over: object = {}): RecordingEvent => ({
  kind: 'click',
  offsetMs: 0,
  pageId: 'page1',
  target: target(description),
  button: 'left',
  modifiers: [],
  ...over,
});
const reload = (): RecordingEvent => ({
  kind: 'reload',
  offsetMs: 0,
  pageId: 'page1',
});
const repeat = (body: RecordingEvent[]): RecordingEvent =>
  repeatUntilVisible(0, body, 12);
const withIndex = (step: RecordingEvent, index: number): RecordingEvent =>
  ({ ...step, index }) as unknown as RecordingEvent;

describe('src/script-library/domain/step-diff.ts', () => {
  it('reports nothing for equal steps', () => {
    const steps = [click('A'), reload()];
    expect(diffSteps(steps, steps)).toStrictEqual({ lines: [], changed: 0 });
  });

  it('describes an added and a removed step', () => {
    const before = [click('A'), click('B')];
    const after = [click('A'), reload()];

    expect(diffSteps(before, after)).toStrictEqual({
      lines: ['- 1 click B', '+ 1 reload '.trimEnd()],
      changed: 2,
    });
  });

  it('pairs by index hint, so an edited step is a change not a remove and add', () => {
    const before = [click('A'), click('B')];
    const after = [withIndex(click('A'), 0), withIndex(click('B2'), 1)];

    expect(diffSteps(before, after).lines).toStrictEqual(['~ 1 click B2']);
  });

  it('pairs equal content when the hints are missing, ignoring shifted positions', () => {
    const before = [click('A'), click('B')];
    const after = [reload(), click('A'), click('B')];

    expect(diffSteps(before, after).lines).toStrictEqual(['+ 0 reload']);
  });

  it('reports a step that moved into a repeat, and the repeat added', () => {
    const before = [click('Next month')];
    const after = [repeat([click('Next month')])];

    const { lines } = diffSteps(before, after);

    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatch(/^\+ 0 repeat until /u);
    expect(lines[1]).toBe('~ 1 click Next month moved into step 0');
  });

  it('reports a step that left its parent', () => {
    const before = [repeat([click('A')])];
    const after = [click('A')];

    expect(diffSteps(before, after).lines).toContain(
      '~ 0 click A moved out to the top level',
    );
  });

  it('counts a changed container shell, not its unchanged children', () => {
    const inner = click('A');
    const before = [repeat([inner])];
    const after = [
      withIndex(
        {
          ...repeat([withIndex(inner, 1)]),
          maxIterations: 5,
        } as RecordingEvent,
        0,
      ),
    ];

    expect(diffSteps(before, after).lines).toHaveLength(1);
  });

  it('never shows a typed value or a URL query', () => {
    const fill = (value: string): RecordingEvent => ({
      kind: 'fill',
      offsetMs: 0,
      pageId: 'page1',
      target: target('Password'),
      value,
      isSensitive: true,
    });
    const goto = (url: string): RecordingEvent => ({
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url,
    });
    const before = [fill('hunter2'), goto('https://a.test/p?token=abc')];
    const after = [fill('swordfish'), goto('https://a.test/p?token=xyz')];

    const text = diffSteps(before, after).lines.join('\n');

    expect(text).toContain('fill Password');
    expect(text).not.toMatch(/hunter2|swordfish|token|abc|xyz/u);
  });

  it('caps the lines at 200 and says how many more', () => {
    const before = Array.from({ length: 205 }, (_, i) =>
      click(`S${String(i)}`),
    );

    const { lines, changed } = diffSteps(before, []);

    expect(changed).toBe(205);
    expect(lines).toHaveLength(201);
    expect(lines[200]).toBe('and 5 more');
  });
});
