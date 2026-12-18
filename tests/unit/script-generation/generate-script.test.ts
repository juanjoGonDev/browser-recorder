import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  BASIC_RECORDING,
  HOSTILE_RECORDING,
  HOSTILE_VALUE,
  MULTI_TAB_RECORDING,
  recordingOf,
} from '../../support/golden-recordings.ts';
import { checkModuleSyntax } from '../../support/node-check.ts';
import {
  ACCEPT_TARGET,
  clickAt,
  visibleIf,
} from '../../support/tui-fixtures.ts';

const GOLDENS = path.join(import.meta.dirname, 'goldens');
const IMPORT_SOURCE = /^import\b[^'"]*['"]([^'"]+)['"]/gmu;

function golden(name: string): string {
  return readFileSync(path.join(GOLDENS, name), 'utf8');
}

function importedModules(script: string): string[] {
  return [...script.matchAll(IMPORT_SOURCE)].map((match) => match[1]);
}

const BRAVE_MANAGED = recordingOf(BASIC_RECORDING.events, {
  browser: { browserId: 'brave', profileMode: 'managed', sourceProfile: null },
});
const LEGACY_EMULATED = recordingOf(BASIC_RECORDING.events, {
  display: { kind: 'emulated', width: 800, height: 600 },
});

const FIELD = {
  locator: { kind: 'label', text: 'Email' },
  nth: null,
  framePath: [],
  description: 'Email',
} as const;
const MULTI_FOCUS_RECORDING = recordingOf([
  { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://example.com/' },
  {
    kind: 'click',
    offsetMs: 200,
    pageId: 'page1',
    target: FIELD,
    button: 'left',
    modifiers: [],
  },
  {
    kind: 'fill',
    offsetMs: 900,
    pageId: 'page1',
    target: FIELD,
    value: 'a',
    isSensitive: false,
  },
  { kind: 'press', offsetMs: 1200, pageId: 'page1', target: null, key: 'Tab' },
  {
    kind: 'fill',
    offsetMs: 1900,
    pageId: 'page1',
    target: FIELD,
    value: 'b',
    isSensitive: false,
  },
]);

const CASES = [
  ['basic.mjs', BASIC_RECORDING],
  ['brave-managed.mjs', BRAVE_MANAGED],
  ['legacy-emulated.mjs', LEGACY_EMULATED],
  ['multi-tab.mjs', MULTI_TAB_RECORDING],
  ['hostile.mjs', HOSTILE_RECORDING],
] as const;

describe('src/script-generation/domain/generate-script.ts', () => {
  it.each(CASES)(
    'matches the golden script %s byte for byte',
    (name, recording) => {
      expect(generateScript(recording)).toBe(golden(name));
    },
  );

  it.each(CASES)(
    'never runs code in the page main world in %s',
    (_name, recording) => {
      const script = generateScript(recording);
      expect(script).not.toMatch(
        /\.(?:evaluate|evaluateHandle|evaluateAll|\$eval|\$\$eval|waitForFunction|addInitScript|addScriptTag|exposeFunction|exposeBinding)\(/u,
      );
    },
  );

  it.each(CASES)(
    'sends no enable call of the Runtime or Console domains in %s',
    (_name, recording) => {
      const forbidden = new RegExp(
        ['Runtime', 'Console'].map((domain) => `${domain}\\.enable`).join('|'),
        'u',
      );
      expect(generateScript(recording)).not.toMatch(forbidden);
    },
  );

  it('scrolls through the isolated-world runtime helper only', () => {
    const script = generateScript(BASIC_RECORDING);
    expect(script).toContain('const input10 = rt.scroll(page1, [], [0, 640]);');
    expect(script).toContain('worldName: SCROLL_WORLD');
    expect(script).toContain("'Runtime.callFunctionOn'");
  });

  it.each(CASES)(
    'produces a parseable ES module for %s',
    (_name, recording) => {
      expect(checkModuleSyntax(generateScript(recording))).toStrictEqual({
        isValid: true,
        stderr: '',
      });
    },
  );

  it.each(CASES)(
    'is byte-identical when generated twice for %s',
    (_name, recording) => {
      expect(generateScript(recording)).toBe(generateScript(recording));
    },
  );

  it.each(CASES)(
    'imports only patchright and node builtins in %s',
    (_name, recording) => {
      const modules = importedModules(generateScript(recording));
      expect(modules).toContain('patchright');
      expect(
        modules.filter(
          (name) => name !== 'patchright' && !name.startsWith('node:'),
        ),
      ).toStrictEqual([]);
    },
  );

  it.each(['recorded', 'human', 'banana'])(
    'is byte-identical whatever the timing environment says (%s)',
    (mode) => {
      const before = generateScript(BASIC_RECORDING);
      vi.stubEnv('BROWSER_RECORDER_TIMING', mode);
      vi.stubEnv('BROWSER_RECORDER_HUMAN_DELAY', '1-2');
      vi.stubEnv('BROWSER_RECORDER_SEED', '9');
      try {
        expect(generateScript(BASIC_RECORDING)).toBe(before);
      } finally {
        vi.unstubAllEnvs();
      }
    },
  );

  it('schedules every step at its recorded absolute offset', () => {
    const script = generateScript(BASIC_RECORDING);
    const offsets = [
      ...script.matchAll(
        /await rt\.at\((\d+)(?:, \{[^}]*\})?\); rt\.mark\((\d+)\);/gu,
      ),
    ].map((match) => [Number(match[1]), Number(match[2])]);
    expect(offsets).toStrictEqual(
      BASIC_RECORDING.events.map((event, index) => [event.offsetMs, index]),
    );
  });

  it('builds the plan of an input step before its marker and performs it after', () => {
    const lines = generateScript(BASIC_RECORDING).split('\n');
    const planAt = lines.findIndex((line) =>
      line.includes('const input3 = rt.click('),
    );
    expect(planAt).toBeGreaterThan(0);
    expect(lines[planAt + 1]).toBe(
      '  await rt.at(900, { input: input3, page: page1 }); rt.mark(3);',
    );
    expect(lines[planAt + 2]).toBe('  await input3.perform();');
  });

  it('passes passive plans, which never arm, as passive', () => {
    const script = generateScript(BASIC_RECORDING);
    expect(script).toContain(
      'await rt.at(400, { isPassive: true, input: input2 }); rt.mark(2);',
    );
    expect(script).toContain(
      'await rt.at(4000, { isPassive: true, input: input10 }); rt.mark(10);',
    );
  });

  it('marks a fill after a click on the same field as already focused', () => {
    const script = generateScript(MULTI_FOCUS_RECORDING);
    expect(script).toMatch(/rt\.fill\([^\n]*, \{ isFocused: true \}\);/u);
    expect(script.match(/isFocused: true/gu)).toHaveLength(2);
  });

  it('bounds a drag by the offset of the step after it', () => {
    const script = generateScript(MULTI_TAB_RECORDING);
    expect(script).toMatch(/rt\.drag\([^\n]*, \{ nextOffsetMs: \d+ \}\);/u);
  });

  it('marks only the steps that observe a consequence as follow-ups', () => {
    const base = { pageId: 'page1' } as const;
    const script = generateScript(
      recordingOf([
        {
          ...base,
          kind: 'page-opened',
          offsetMs: 0,
          openerPageId: null,
          cause: 'user',
          url: 'about:blank',
        },
        { ...base, kind: 'goto', offsetMs: 0, url: 'https://example.com/' },
        {
          ...base,
          kind: 'wait-for-url',
          offsetMs: 100,
          url: 'https://example.com/a',
        },
        {
          ...base,
          kind: 'dialog',
          offsetMs: 200,
          dialogType: 'alert',
          message: 'hi',
          defaultValue: '',
          ordinal: 1,
          action: 'accept',
          promptText: null,
        },
        {
          ...base,
          kind: 'set-input-files',
          offsetMs: 300,
          fileNames: ['a.txt'],
        },
        { ...base, kind: 'reload', offsetMs: 400 },
        {
          ...base,
          pageId: 'page2',
          kind: 'page-opened',
          offsetMs: 500,
          openerPageId: 'page1',
          cause: 'action',
          url: 'https://example.com/b',
        },
        {
          ...base,
          pageId: 'page3',
          kind: 'page-opened',
          offsetMs: 600,
          openerPageId: 'page1',
          cause: 'user',
          url: 'https://example.com/c',
        },
      ] as never),
    );
    const follow = [
      ...script.matchAll(
        /await rt\.at\((\d+)(?<followUp>, \{ isFollowUp: true \})?(?:, \{ (?:page: page\d+|isPassive: true) \})?\);/gu,
      ),
    ].map((match) => [
      Number(match[1]),
      match.groups?.['followUp'] !== undefined,
    ]);
    expect(follow).toStrictEqual([
      [0, true],
      [0, false],
      [100, true],
      [200, true],
      [300, true],
      [400, false],
      [500, true],
      [600, false],
    ]);
  });

  it('names the page an acting step acts on, so only its navigation log is armed', () => {
    const base = { pageId: 'page2' } as const;
    const script = generateScript(
      recordingOf([
        { kind: 'reload', offsetMs: 0, pageId: 'page1' },
        {
          kind: 'page-opened',
          offsetMs: 100,
          pageId: 'page2',
          openerPageId: 'page1',
          cause: 'user',
          url: 'https://example.com/b',
        },
        { ...base, kind: 'reload', offsetMs: 200 },
        {
          ...base,
          kind: 'wait-for-url',
          offsetMs: 300,
          url: 'https://example.com/c',
        },
        { ...base, kind: 'press', offsetMs: 400, target: null, key: 'Enter' },
      ] as never),
    );

    expect(script).toContain('await rt.at(0, { page: page1 });');
    // A tab the person opens acts on no page that exists: it arms nothing, so it
    // cannot hide a navigation another page already made.
    expect(script).toContain('await rt.at(100, { isPassive: true });');
    expect(script).not.toContain('await rt.at(100);');
    expect(script).toContain('await rt.at(200, { page: page2 });');
    expect(script).toContain('await rt.at(300, { isFollowUp: true });');
    expect(script).toContain('await rt.at(400, { page: page2 });');
  });

  it('marks scroll and hover as passive so they never re-arm the navigation log', () => {
    const base = { pageId: 'page1' } as const;
    const target = BASIC_RECORDING.events.find(
      (event) => event.kind === 'hover',
    );
    const script = generateScript(
      recordingOf([
        { ...base, kind: 'reload', offsetMs: 0 },
        { ...base, kind: 'scroll', offsetMs: 100, target: null, x: 0, y: 5 },
        { ...base, kind: 'hover', offsetMs: 200, target: target?.target },
        { ...base, kind: 'press', offsetMs: 300, target: null, key: 'Enter' },
      ] as never),
    );
    const passive = [
      ...script.matchAll(
        /await rt\.at\((\d+)(?<passive>, \{ isPassive: true(?:, input: input\d+)? \})?(?:, \{ (?:input: input\d+)?(?:, )?(?:page: page\d+)? \})?\);/gu,
      ),
    ].map((match) => [
      Number(match[1]),
      match.groups?.['passive'] !== undefined,
    ]);
    expect(passive).toStrictEqual([
      [0, false],
      [100, true],
      [200, true],
      [300, false],
    ]);
  });

  it('starts the clock after the first page exists and finishes with done', () => {
    const script = generateScript(BASIC_RECORDING);
    const lines = script.split('\n').map((line) => line.trim());
    expect(
      lines.indexOf(
        'const page1 = context.pages()[0] ?? (await context.newPage());',
      ),
    ).toBeLessThan(lines.indexOf('rt.start();'));
    expect(lines).toContain('rt.done();');
    expect(lines).toContain(
      '} catch (error) { await rt.fail(error); } finally { await close(); }',
    );
  });

  it('hands the browser close to the runtime and awaits the failure report', () => {
    const lines = generateScript(BASIC_RECORDING)
      .split('\n')
      .map((line) => line.trim());
    expect(lines).toContain('const rt = createRuntime(context, { close });');
    expect(lines).toContain('rt.onAbort(close);');
    expect(lines.filter((line) => line.includes('rt.fail('))).toStrictEqual([
      '} catch (error) { await rt.fail(error); } finally { await close(); }',
    ]);
  });

  it('settles the network after the last step and only on the success path', () => {
    const lines = generateScript(BASIC_RECORDING)
      .split('\n')
      .map((line) => line.trim());
    const settleAt = lines.indexOf('await rt.settle();');
    expect(settleAt).toBeGreaterThan(lines.indexOf('rt.start();'));
    expect(lines[settleAt + 1]).toBe('rt.done();');
    expect(lines.filter((line) => line.includes('rt.settle()'))).toHaveLength(
      1,
    );
    expect(
      lines.indexOf(
        '} catch (error) { await rt.fail(error); } finally { await close(); }',
      ),
    ).toBeGreaterThan(settleAt);
  });

  it('settles even when the recording has no steps', () => {
    expect(generateScript(recordingOf([]))).toContain(
      'await rt.settle();\n  rt.done();',
    );
  });

  it('reuses the page the persistent context opens instead of a second tab', () => {
    const script = generateScript(BASIC_RECORDING);
    expect(script).toContain('context.pages()[0] ?? (await context.newPage())');
    expect(script).not.toContain('const page1 = await context.newPage();');
  });

  it('opens the context from the recorded window display', () => {
    const script = generateScript(BASIC_RECORDING);
    expect(script).toContain(
      'await openContext(chromium, { kind: "window", width: 1280, height: 800 })',
    );
  });

  it('opens the context from the recorded emulated display', () => {
    const script = generateScript(
      recordingOf([], {
        display: { kind: 'emulated', width: 800, height: 600 },
      }),
    );
    expect(script).toContain(
      'await openContext(chromium, { kind: "emulated", width: 800, height: 600 })',
    );
  });

  it('launches through the persistent context and no throwaway browser', () => {
    const script = generateScript(BASIC_RECORDING);
    expect(script).toContain('launchPersistentContext(');
    expect(script).not.toContain('chromium.launch(');
    expect(script).not.toContain('browser.newContext');
    expect(script).not.toContain('browser.close');
  });

  it.each([
    [
      { browserId: 'brave', profileMode: 'managed', sourceProfile: null },
      'brave, managed profile',
    ],
    [
      {
        browserId: 'chrome',
        profileMode: 'copy-of-real',
        sourceProfile: 'Profile 2',
      },
      'chrome, copy-of-real profile',
    ],
    [
      { browserId: 'bundled', profileMode: 'ephemeral', sourceProfile: null },
      'bundled, ephemeral profile',
    ],
  ] as const)(
    'names the recorded browser and mode in the header for %j',
    (browser, text) => {
      const script = generateScript(recordingOf([], { browser }));
      expect(script.split('\n')[1]).toBe(`// Recorded with: ${text}.`);
    },
  );

  it('never lets a hand-edited browser id break out of the header comment', () => {
    const script = generateScript(
      recordingOf([], {
        browser: {
          browserId: 'x\nprocess.exit(1)' as never,
          profileMode: 'managed',
          sourceProfile: null,
        },
      }),
    );
    expect(script).not.toContain('process.exit(1)');
    expect(script.split('\n')[1]).toBe(
      '// Recorded with: unknown browser, managed profile.',
    );
  });

  it('reads as bundled and ephemeral for a recording migrated from version 1', () => {
    const script = generateScript(
      recordingOf([], {
        display: { kind: 'emulated', width: 1280, height: 800 },
      }),
    );
    expect(script.split('\n')[1]).toBe(
      '// Recorded with: bundled, ephemeral profile.',
    );
  });

  it('registers dialog and file queues on the page that owns them', () => {
    const script = generateScript(MULTI_TAB_RECORDING);
    expect(script).toContain(
      'rt.expectDialogs(page1, [{ index: 3, ordinal: 1, action: "accept", promptText: "Ana" }]);',
    );
    expect(script).toContain(
      'rt.expectFiles(page1, [{ index: 5, fileNames: ["report.pdf", "photo.png"] }]);',
    );
    expect(script).toContain(
      'rt.expectDialogs(page2, [{ index: 8, ordinal: 1, action: "dismiss", promptText: null }]);',
    );
  });

  it('registers a dialog handler on a page that has no recorded dialog', () => {
    expect(generateScript(recordingOf([]))).toContain(
      'rt.expectDialogs(page1, []);',
    );
  });

  it('renders the ordinal and an unanswered dialog as it is', () => {
    const script = generateScript(
      recordingOf([
        {
          kind: 'dialog',
          offsetMs: 1,
          pageId: 'page1',
          dialogType: 'confirm',
          message: 'Sure?',
          defaultValue: '',
          ordinal: 4,
          action: null,
          promptText: null,
        },
      ]),
    );
    expect(script).toContain(
      'rt.expectDialogs(page1, [{ index: 0, ordinal: 4, action: null, promptText: null }]);',
    );
  });

  it('never leaks a recorded value outside a string literal', () => {
    const script = generateScript(HOSTILE_RECORDING);
    expect(script).not.toContain(`(${HOSTILE_VALUE})`);
    expect(script).toContain('\\"); process.exit(1); (\\"');
  });

  it('does not put the recording name into the script', () => {
    expect(generateScript(HOSTILE_RECORDING)).not.toContain('evil');
  });

  it('throws naming the unsupported type and index, producing nothing', () => {
    const events = [
      ...BASIC_RECORDING.events.slice(0, 2),
      {
        kind: 'teleport',
        offsetMs: 900,
        pageId: 'page1',
      } as unknown as RecordingEvent,
    ];
    expect(() => generateScript(recordingOf(events))).toThrow(
      'Unsupported event type "teleport" at index 2',
    );
  });

  it('rejects a display that is not finite numbers', () => {
    const recording = recordingOf([], {
      display: { kind: 'window', width: Number.NaN, height: 1 },
    });
    expect(() => generateScript(recording)).toThrow(/finite/);
  });

  describe('conditions', () => {
    const fillField: RecordingEvent = {
      kind: 'fill',
      offsetMs: 2600,
      pageId: 'page1',
      target: FIELD,
      value: 'x',
      isSensitive: false,
    };
    const clickField: RecordingEvent = {
      kind: 'click',
      offsetMs: 2200,
      pageId: 'page1',
      target: FIELD,
      button: 'left',
      modifiers: [],
    };
    const gotoStep: RecordingEvent = {
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url: 'https://example.com/',
    };

    function scriptOf(events: readonly RecordingEvent[]): string {
      return generateScript(recordingOf(events, { schemaVersion: 3 }));
    }

    it('runs a branch block, reports the other one and moves the clock past it', () => {
      const script = scriptOf([
        gotoStep,
        visibleIf(1000, [clickAt(2000, 'Accept')], [clickAt(9000, 'Other')]),
        clickAt(9500, 'After'),
      ]);
      expect(script).toContain(
        'await rt.at(1000, { isFollowUp: true }); rt.mark(1);\n' +
          '  if (await rt.decide({ page: page1, windowMs: Number("5000"), then: [Number("2"), Number("2")], else: [Number("3"), Number("3")] }, async (probe) => await probe.state(page1.getByRole("button", { name: "Accept", exact: true }), "visible"))) {\n' +
          '    const input2 = rt.click(page1.locator("#x"));\n',
      );
      expect(script).toContain(
        '  } else {\n    rt.reach(2000);\n    const input3 = rt.click(',
      );
      expect(script).toContain(
        '  }\n  rt.reach(9000);\n  const input4 = rt.click(page1.locator("#x"));\n  await rt.at(9500, { input: input4, page: page1 }); rt.mark(4);',
      );
      expect(checkModuleSyntax(script)).toEqual({ isValid: true, stderr: '' });
    });

    it('starts a branch where the other one recorded before it ends, keeping its own pause', () => {
      const thenFirst = scriptOf([
        visibleIf(
          1000,
          [clickAt(2000), clickAt(20_000)],
          [clickAt(21_000, 'Other')],
        ),
      ]);
      expect(thenFirst).toContain(') {\n    const input1 = rt.click(');
      expect(thenFirst).toContain(
        '  } else {\n    rt.reach(20000);\n    const input3 = rt.click(',
      );
      expect(thenFirst).toContain('await rt.at(21000, { input: input3');

      const elseFirst = scriptOf([
        visibleIf(
          1000,
          [clickAt(21_000, 'Late')],
          [clickAt(2000), clickAt(20_000)],
        ),
      ]);
      expect(elseFirst).toContain(
        ') {\n    rt.reach(20000);\n    const input1 = rt.click(',
      );
      expect(elseFirst).toContain('  } else {\n    const input2 = rt.click(');
      expect(checkModuleSyntax(elseFirst).isValid).toBe(true);
    });

    it('numbers nested branches in run order and omits an empty else', () => {
      const inner = visibleIf(3000, [clickAt(3100)]);
      const script = scriptOf([
        visibleIf(1000, [clickAt(2000), inner], [clickAt(4000)]),
      ]);
      expect(script).toContain(
        'then: [Number("1"), Number("3")], else: [Number("4"), Number("4")]',
      );
      expect(script).toContain('then: [Number("3"), Number("3")], else: null');
      expect(script).toContain('rt.mark(3);');
      const body = script.slice(script.indexOf('rt.start();'));
      expect(body.match(/\} else \{/gu)).toHaveLength(1);
      expect(checkModuleSyntax(script).isValid).toBe(true);
    });

    it('renders every predicate from literals, never from code', () => {
      const hostile = '"); process.exit(1); ("';
      const step: RecordingEvent = {
        kind: 'if',
        offsetMs: 0,
        pageId: 'page1',
        condition: {
          windowMs: 125,
          predicate: {
            kind: 'any',
            predicates: [
              {
                kind: 'not',
                predicate: {
                  kind: 'element',
                  target: ACCEPT_TARGET,
                  state: 'exists',
                },
              },
              {
                kind: 'text',
                target: ACCEPT_TARGET,
                source: { kind: 'attribute', name: 'title' },
                operator: 'contains',
                value: { kind: 'literal', text: hostile },
                isCaseSensitive: false,
              },
              {
                kind: 'url',
                operator: 'matches',
                value: { kind: 'literal', text: '^https://' },
                isCaseSensitive: true,
              },
              {
                kind: 'count',
                target: ACCEPT_TARGET,
                comparison: '>=',
                value: { kind: 'literal', number: 2 },
              },
              {
                kind: 'all',
                predicates: [
                  {
                    kind: 'number',
                    target: ACCEPT_TARGET,
                    source: { kind: 'value' },
                    comparison: '<',
                    value: { kind: 'literal', number: 1.5 },
                  },
                  {
                    kind: 'date',
                    target: ACCEPT_TARGET,
                    source: { kind: 'text' },
                    formats: ['iso', 'd MMMM yyyy'],
                    range: {
                      kind: 'between',
                      from: { kind: 'relative', days: -1 },
                      to: { kind: 'absolute', date: '2026-12-31' },
                    },
                  },
                ],
              },
            ],
          },
        },
        then: [],
        else: [],
      };
      const script = scriptOf([step]);
      const accept =
        'page1.getByRole("button", { name: "Accept", exact: true })';
      expect(script).toContain('windowMs: Number("125")');
      expect(script).toContain(
        `async (probe) => await probe.any([async () => probe.not(await probe.state(${accept}, "exists")), ` +
          `async () => probe.text(await probe.read(${accept}, { kind: "attribute", name: "title" }), { operator: "contains", text: "\\"); process.exit(1); (\\"", isCaseSensitive: false }), ` +
          'async () => probe.text(probe.url(), { operator: "matches", text: "^https:\\u002F\\u002F", isCaseSensitive: true }), ' +
          `async () => probe.compare(await probe.count(${accept}), "\\u003E=", Number("2")), ` +
          `async () => await probe.all([async () => probe.compare(await probe.number(${accept}, { kind: "value" }), "\\u003C", Number("1.5")), ` +
          `async () => probe.inRange(await probe.date(${accept}, { kind: "text" }, ["iso", "d MMMM yyyy"]), { kind: "between", from: { kind: "relative", days: Number("-1") }, to: { kind: "absolute", date: "2026-12-31" } })])]))`,
      );
      expect(script).not.toContain(`(${hostile})`);
      expect(checkModuleSyntax(script).isValid).toBe(true);
    });

    it('declares a tab opened inside a branch before the clock starts', () => {
      const opened: RecordingEvent = {
        kind: 'page-opened',
        offsetMs: 2100,
        pageId: 'page2',
        openerPageId: 'page1',
        cause: 'action',
        url: 'https://example.com/new',
      };
      const dialog: RecordingEvent = {
        kind: 'dialog',
        offsetMs: 2300,
        pageId: 'page2',
        dialogType: 'alert',
        message: 'Hi',
        defaultValue: '',
        ordinal: 1,
        action: 'accept',
        promptText: null,
      };
      const script = scriptOf([
        visibleIf(1000, [clickAt(2000), opened, dialog]),
      ]);
      expect(script).toContain('  let page2;\n  rt.start();');
      expect(script).toContain(
        '    page2 = await rt.nextPage();\n    rt.expectDialogs(page2, [{ index: 3, ordinal: 1, action: "accept", promptText: null }]);',
      );
      expect(checkModuleSyntax(script).isValid).toBe(true);
    });

    it('decides a boolean input at once, never pending on the window', () => {
      const step: RecordingEvent = {
        kind: 'if',
        offsetMs: 1000,
        pageId: 'page1',
        condition: {
          windowMs: 5000,
          predicate: {
            kind: 'not',
            predicate: { kind: 'input-is-true', name: 'book' },
          },
        },
        then: [],
        else: [],
      };
      const script = generateScript(
        recordingOf([gotoStep, step], {
          schemaVersion: 3,
          inputs: [
            {
              name: 'book',
              type: 'boolean',
              isRequired: false,
              default: false,
            },
          ],
        }),
      );
      expect(script).toContain(
        'async (probe) => probe.not(((rt.input("book") === true) ? HOLDS : FAILS))',
      );
      expect(checkModuleSyntax(script).isValid).toBe(true);
    });

    it('renders a branch of 150000 steps without spreading them into a call', () => {
      const many = Array.from({ length: 150_000 }, (_, at) =>
        clickAt(2000 + at),
      );
      const script = scriptOf([visibleIf(1000, many)]);
      expect(script).toContain('rt.reach(151999);');
    });

    it('reads input neighbours among the siblings of a branch only', () => {
      const script = scriptOf([
        visibleIf(1000, [clickField], [{ ...fillField, offsetMs: 2300 }]),
        { ...clickField, offsetMs: 2400 },
        fillField,
      ]);
      expect(script.match(/isFocused: true/gu)).toHaveLength(1);
      expect(script).toMatch(
        /const input4 = rt\.fill\([^\n]*\{ isFocused: true \}\);/u,
      );
    });
  });
});
