import { describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { checkModuleSyntax } from '../../support/node-check.ts';
import { clickAt } from '../../support/tui-fixtures.ts';
import {
  pickFirst,
  repeatUntil,
  slotCondition,
} from '../../support/workflow-steps.ts';

const GOTO: RecordingEvent = {
  kind: 'goto',
  offsetMs: 0,
  pageId: 'page1',
  url: 'https://x.test/',
};

function scriptOf(...events: readonly RecordingEvent[]): string {
  return generateScript(recordingOf([GOTO, ...events]));
}

function lines(script: string): string[] {
  return script.split('\n').map((line) => line.trim());
}

describe('src/script-generation/domain/render-workflow-steps.ts', () => {
  it('renders a repeat as a loop that checks, runs its body and moves the clock on', () => {
    const script = scriptOf(
      repeatUntil(1800, [clickAt(2300, 'Next month')]),
      clickAt(3000, 'Confirm'),
    );
    const text = lines(script);
    expect(text).toContain(
      'await rt.at(1800, { isFollowUp: true }); rt.mark(1);',
    );
    const start = text.findIndex((line) => line.startsWith('await rt.repeat('));
    expect(text[start]).toBe('await rt.repeat({');
    expect(text[start + 1]).toBe(
      'spec: { page: page1, step: 1, body: [2, 2], startMs: 1800, maxIterations: 12, windowMs: 3000, ifExhausted: "fail" },',
    );
    expect(text[start + 2]).toMatch(
      /^evaluate: async \(probe\) => await probe\.some\(page1\.locator\("button\.slot"\), async \(probe, item\) => await probe\.all\(/u,
    );
    expect(text[start + 2]).toMatch(/, 100\),$/u);
    expect(text[start + 3]).toBe('body: async () => {');
    // The body keeps the shape of a recorded click, then the clock moves on.
    expect(text.slice(start + 4, start + 8)).toEqual([
      expect.stringMatching(/^const input2 = rt\.click\(/u),
      expect.stringMatching(/^await rt\.at\(2300, /u),
      'await input2.perform();',
      '},',
    ]);
    expect(text[start + 8]).toBe('});');
    expect(text[start + 9]).toBe('rt.reach(2300);');
    expect(script).toContain('rt.mark(3);');
  });

  it('renders every candidate check against the candidate, never a target', () => {
    const script = scriptOf(repeatUntil(1, [clickAt(2)]));
    expect(script).toContain('await probe.state(item, "enabled")');
    expect(script).toContain(
      'probe.inRange(await probe.date(item, { kind: "attribute", name: "data-date" }, ["iso"]), { kind: "on-or-after", date: { kind: "absolute", date: rt.input("from") } })',
    );
  });

  it('renders a guarded retry condition after the appointment condition', () => {
    const script = scriptOf(
      repeatUntil(1, [clickAt(2)], { retryWhen: slotCondition(0) }),
    );
    const text = lines(script);
    const start = text.findIndex((line) => line.startsWith('await rt.repeat('));

    expect(text[start + 1]).toContain('retryWindowMs: 0');
    expect(text[start + 2]).toMatch(/^evaluate: async \(probe\) => /u);
    expect(text[start + 3]).toMatch(/^evaluateRetry: async \(probe\) => /u);
    expect(text[start + 4]).toBe('body: async () => {');
  });

  it('renders a pick-first with its scan, its plan and its action', () => {
    const script = scriptOf(pickFirst(4100));
    const text = lines(script);
    expect(text).toContain('await rt.at(4100, { page: page1 }); rt.mark(1);');
    expect(text).toContain(
      'const pick1 = await rt.pick({ page: page1, step: 1, windowMs: 5000, maxCandidates: 100, ifNone: "fail" }, page1.locator("button.slot"), async (probe, item) => await probe.all([async () => await probe.state(item, "enabled"), async () => probe.inRange(await probe.date(item, { kind: "attribute", name: "data-date" }, ["iso"]), { kind: "on-or-after", date: { kind: "absolute", date: rt.input("from") } })]));',
    );
    expect(text).toContain('if (pick1 !== null) {');
    expect(text).toContain('const input1 = rt.click(pick1.locator);');
    expect(text).toContain('await input1.perform();');
  });

  it('fills the picked candidate with a value that may come from an input', () => {
    const script = scriptOf(
      pickFirst(1, {
        where: { kind: 'element', state: 'visible' },
        ifNone: 'skip',
        action: { kind: 'fill', value: { kind: 'input', name: 'who' } },
      }),
    );
    expect(script).toContain('ifNone: "skip"');
    expect(script).toContain(
      'const input1 = rt.fill(pick1.locator, rt.text([{ name: "who" }]));',
    );
  });

  it('numbers the steps of a body and of the steps after it in run order', () => {
    const script = scriptOf(
      repeatUntil(1, [clickAt(2), pickFirst(3)]),
      clickAt(4),
    );
    expect(script).toContain('body: [2, 3]');
    expect(script).toContain('step: 3,');
    expect(script).toContain('rt.mark(4);');
  });

  it('writes a script that is valid JavaScript, with a loop and a pick inside it', () => {
    const script = scriptOf(repeatUntil(1, [pickFirst(3)]));
    expect(checkModuleSyntax(script).isValid).toBe(true);
  });

  it('never lets a recorded string reach the script as code', () => {
    const hostile = '"); process.exit(9); ("';
    const script = scriptOf(
      pickFirst(1, {
        target: {
          locator: { kind: 'css', selector: hostile },
          nth: null,
          framePath: [],
          description: hostile,
        },
        where: {
          kind: 'text',
          source: { kind: 'attribute', name: 'data-x' },
          operator: 'equals',
          value: { kind: 'literal', text: hostile },
          isCaseSensitive: true,
        },
      }),
    );
    expect(checkModuleSyntax(script).isValid).toBe(true);
    // Each use is one quoted string literal, so the quote cannot end it early.
    expect(script.split(JSON.stringify(hostile))).toHaveLength(3);
  });
});
