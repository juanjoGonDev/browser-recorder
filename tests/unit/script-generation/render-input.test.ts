import { describe, expect, it } from 'vitest';

import { renderInputPlan } from '../../../src/script-generation/domain/render-input.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';

const SAVE: Target = {
  locator: { kind: 'role', role: 'button', name: 'Save' },
  nth: null,
  framePath: [],
  description: 'Save button',
};
const FIELD: Target = {
  locator: { kind: 'label', text: 'Name' },
  nth: 1,
  framePath: ['iframe#form'],
  description: 'Name field',
};
const SAVE_EXPR = 'page1.getByRole("button", { name: "Save", exact: true })';
const FIELD_EXPR =
  'page1.frameLocator("iframe#form").getByLabel("Name", { exact: true }).nth(1)';

type Tail<T> = T extends RecordingEvent
  ? Omit<T, 'offsetMs' | 'pageId'>
  : never;

function at(
  event: Tail<RecordingEvent>,
  offsetMs = 100,
  pageId: RecordingEvent['pageId'] = 'page1',
): RecordingEvent {
  return { offsetMs, pageId, ...event };
}

const plan = (
  event: RecordingEvent,
  events: readonly RecordingEvent[] = [event],
  index = events.indexOf(event),
): string[] => renderInputPlan(event, index, { events, position: index });

describe('src/script-generation/domain/render-input.ts', () => {
  it.each<[string, RecordingEvent, string]>([
    [
      'plain click',
      at({ kind: 'click', target: SAVE, button: 'left', modifiers: [] }),
      `const input0 = rt.click(${SAVE_EXPR});`,
    ],
    [
      'right click with modifiers',
      at({
        kind: 'click',
        target: SAVE,
        button: 'right',
        modifiers: ['Shift', 'Alt'],
      }),
      `const input0 = rt.click(${SAVE_EXPR}, { button: "right", modifiers: ["Shift", "Alt"] });`,
    ],
    [
      'middle click',
      at({ kind: 'click', target: SAVE, button: 'middle', modifiers: [] }),
      `const input0 = rt.click(${SAVE_EXPR}, { button: "middle" });`,
    ],
    [
      'dblclick',
      at({ kind: 'dblclick', target: SAVE, modifiers: [] }),
      `const input0 = rt.dblclick(${SAVE_EXPR});`,
    ],
    [
      'dblclick with modifier',
      at({ kind: 'dblclick', target: SAVE, modifiers: ['Control'] }),
      `const input0 = rt.dblclick(${SAVE_EXPR}, { modifiers: ["Control"] });`,
    ],
    [
      'hover inside a frame on another page',
      at({ kind: 'hover', target: FIELD }, 100, 'page2'),
      `const input0 = rt.hover(${FIELD_EXPR.replace('page1', 'page2')});`,
    ],
    [
      'check',
      at({ kind: 'check', target: SAVE, checked: true }),
      `const input0 = rt.check(${SAVE_EXPR}, true);`,
    ],
    [
      'uncheck',
      at({ kind: 'check', target: SAVE, checked: false }),
      `const input0 = rt.check(${SAVE_EXPR}, false);`,
    ],
    [
      'select-option',
      at({ kind: 'select-option', target: FIELD, values: ['a', 'b'] }),
      `const input0 = rt.select(${FIELD_EXPR}, ["a", "b"]);`,
    ],
    [
      'page scroll',
      at({ kind: 'scroll', target: null, x: 0, y: 640 }),
      'const input0 = rt.scroll(page1, [], [0, 640]);',
    ],
    [
      'element scroll',
      at({ kind: 'scroll', target: SAVE, x: 5, y: 10 }),
      `const input0 = rt.scroll(page1, [${SAVE_EXPR}], [5, 10]);`,
    ],
  ])('plans %s', (_name, event, expected) => {
    expect(plan(event)).toStrictEqual([expected]);
  });

  it('lists every frame element first for a scroll inside nested iframes', () => {
    const event = at({
      kind: 'scroll',
      target: {
        locator: { kind: 'css', selector: '#panel' },
        nth: null,
        framePath: ['iframe#outer', 'iframe[name="inner"]'],
        description: 'Panel',
      },
      x: 0,
      y: 250,
    });
    expect(plan(event)).toStrictEqual([
      'const input0 = rt.scroll(page1, [page1.locator("iframe#outer"), page1.frameLocator("iframe#outer").locator("iframe[name=\\"inner\\"]"), page1.frameLocator("iframe#outer").frameLocator("iframe[name=\\"inner\\"]").locator("#panel")], [0, 250]);',
    ]);
  });

  it('names the plan after the step index', () => {
    const events = [
      at({ kind: 'reload' }),
      at({ kind: 'hover', target: SAVE }),
      at({ kind: 'hover', target: SAVE }),
    ];
    expect(plan(events[2], events)).toStrictEqual([
      `const input2 = rt.hover(${SAVE_EXPR});`,
    ]);
  });

  describe('a fill', () => {
    const fill = (offsetMs: number) =>
      at(
        { kind: 'fill', target: FIELD, value: 'Ana', isSensitive: false },
        offsetMs,
      );

    it('clicks in by default', () => {
      expect(plan(fill(900))).toStrictEqual([
        `const input0 = rt.fill(${FIELD_EXPR}, "Ana");`,
      ]);
    });

    it('is marked as already focused after a click on the same target', () => {
      const events = [
        at(
          { kind: 'click', target: FIELD, button: 'left', modifiers: [] },
          100,
        ),
        fill(900),
      ];
      expect(plan(events[1], events)).toStrictEqual([
        `const input1 = rt.fill(${FIELD_EXPR}, "Ana", { isFocused: true });`,
      ]);
    });

    it('is marked as already focused after a Tab press', () => {
      const events = [
        at({ kind: 'press', target: null, key: 'Tab' }, 100),
        fill(900),
      ];
      expect(plan(events[1], events)).toStrictEqual([
        `const input1 = rt.fill(${FIELD_EXPR}, "Ana", { isFocused: true });`,
      ]);
    });

    it('clicks in after a click on another target', () => {
      const events = [
        at({ kind: 'click', target: SAVE, button: 'left', modifiers: [] }, 100),
        fill(900),
      ];
      expect(plan(events[1], events)).toStrictEqual([
        `const input1 = rt.fill(${FIELD_EXPR}, "Ana");`,
      ]);
    });

    it('keeps a hostile value as data', () => {
      const event = at({
        kind: 'fill',
        target: SAVE,
        value: '"); process.exit(1); ("',
        isSensitive: false,
      });
      expect(plan(event)).toStrictEqual([
        `const input0 = rt.fill(${SAVE_EXPR}, "\\"); process.exit(1); (\\"");`,
      ]);
    });
  });

  describe('a drag', () => {
    const drag = at({ kind: 'drag-and-drop', source: SAVE, target: FIELD });

    it('carries the offset of the next step, which bounds the carry', () => {
      const events = [drag, at({ kind: 'reload' }, 1750)];
      expect(plan(drag, events)).toStrictEqual([
        `const input0 = rt.drag(${SAVE_EXPR}, ${FIELD_EXPR}, { nextOffsetMs: 1750 });`,
      ]);
    });

    it('has no bound for the last step', () => {
      expect(plan(drag)).toStrictEqual([
        `const input0 = rt.drag(${SAVE_EXPR}, ${FIELD_EXPR});`,
      ]);
    });
  });

  it('plans nothing for a step that is not an input', () => {
    for (const event of [
      at({ kind: 'goto', url: 'https://example.com/' }),
      at({ kind: 'press', target: null, key: 'Escape' }),
      at({ kind: 'reload' }),
      at({ kind: 'wait-for-url', url: 'https://example.com/' }),
    ]) {
      expect(plan(event)).toStrictEqual([]);
    }
  });

  it('is the same when run twice for the same events', () => {
    const events = [
      at({ kind: 'press', target: null, key: 'Tab' }),
      at({ kind: 'fill', target: FIELD, value: 'x', isSensitive: false }, 400),
    ];
    expect(plan(events[1], events)).toStrictEqual(plan(events[1], events));
  });

  it.each(['page1; evil()', 'page 2'])(
    'refuses a hostile page variable %j even for a target-less scroll',
    (pageId) => {
      const event = at(
        { kind: 'scroll', target: null, x: 0, y: 5 },
        100,
        pageId as RecordingEvent['pageId'],
      );
      expect(() => plan(event)).toThrow(/page/iu);
    },
  );

  it.each(['true), process.exit(7), (true', 1, null, 'false'])(
    'refuses a checked value that is not a boolean: %j',
    (checked) => {
      const event = at({
        kind: 'check',
        target: SAVE,
        checked: checked as never,
      });

      expect(() => plan(event)).toThrow(/checked/iu);
    },
  );

  it.each([0, 3])(
    'names the event at index %i in the error about its checked value',
    (index) => {
      const event = at({
        kind: 'check',
        target: SAVE,
        checked: 'yes' as never,
      });
      const events = Array.from({ length: index + 1 }, () => event);

      expect(() => plan(event, events, index)).toThrow(
        `Expected checked of the event at index ${String(index)} to be a boolean`,
      );
    },
  );

  it('still renders both booleans of a check', () => {
    const on = plan(at({ kind: 'check', target: SAVE, checked: true }));
    const off = plan(at({ kind: 'check', target: SAVE, checked: false }));

    expect([on[0], off[0]]).toStrictEqual([
      `const input0 = rt.check(${SAVE_EXPR}, true);`,
      `const input0 = rt.check(${SAVE_EXPR}, false);`,
    ]);
  });
});
