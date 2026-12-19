import { describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  BASIC_RECORDING,
  recordingOf,
} from '../../support/golden-recordings.ts';
import { checkModuleSyntax } from '../../support/node-check.ts';
import {
  clickAt,
  repeatUntilVisible,
  visibleIf,
} from '../../support/tui-fixtures.ts';
import { cssTarget, pickFirst } from '../../support/workflow-steps.ts';

const GOTO: RecordingEvent = {
  kind: 'goto',
  offsetMs: 0,
  pageId: 'page1',
  url: 'https://x.test/',
};

function linesOf(script: string): string[] {
  return script.split('\n').map((line) => line.trim());
}

/** The statements that follow the marker of a step, up to the next marker. */
function afterMark(script: string, step: number): string[] {
  const lines = linesOf(script);
  const at = lines.findIndex((line) => line.endsWith(`rt.mark(${step});`));
  return at < 0 ? [] : lines.slice(at + 1, at + 2);
}

const WORKFLOW = recordingOf([
  GOTO,
  visibleIf(100, [clickAt(200, 'Yes')], [clickAt(300, 'No')]),
  repeatUntilVisible(400, [clickAt(500, 'Next')]),
  pickFirst(600),
]);

describe('src/script-generation/domain/generate-script.ts with stopBefore', () => {
  it('is byte-identical when nothing is asked', () => {
    const plain = generateScript(BASIC_RECORDING);

    expect(generateScript(BASIC_RECORDING, {})).toBe(plain);
    expect(generateScript(BASIC_RECORDING, { stopBefore: undefined })).toBe(
      plain,
    );
    expect(plain).not.toContain('inspectPage');
  });

  it('inspects right after the marker of the step and carries the inspector', () => {
    const recording = recordingOf([GOTO, clickAt(100, 'A'), clickAt(200, 'B')]);

    const script = generateScript(recording, { stopBefore: 1 });

    expect(afterMark(script, 1)).toStrictEqual([
      'await inspectPage(close, page1, null);',
    ]);
    expect(script).toContain('async function inspectPage(close, page, scope)');
    expect(script.match(/await inspectPage\(/gu)).toHaveLength(1);
    expect(checkModuleSyntax(script).isValid).toBe(true);
  });

  it('stops before the first step too', () => {
    const script = generateScript(recordingOf([GOTO, clickAt(100, 'A')]), {
      stopBefore: 0,
    });

    expect(afterMark(script, 0)).toStrictEqual([
      'await inspectPage(close, page1, null);',
    ]);
  });

  it('renders the scope as a locator of the page', () => {
    const script = generateScript(recordingOf([GOTO, clickAt(100, 'A')]), {
      stopBefore: 1,
      scope: cssTarget('.calendar'),
    });

    expect(afterMark(script, 1)).toStrictEqual([
      'await inspectPage(close, page1, page1.locator(".calendar"));',
    ]);
  });

  it('stops before the decision of an if, the loop of a repeat and the scan of a pick', () => {
    const cases = [1, 4, 6] as const;
    for (const step of cases) {
      const script = generateScript(WORKFLOW, { stopBefore: step });

      expect(afterMark(script, step), String(step)).toStrictEqual([
        'await inspectPage(close, page1, null);',
      ]);
      expect(checkModuleSyntax(script).isValid, String(step)).toBe(true);
    }
  });

  it('stops before a step inside a branch or a loop', () => {
    for (const step of [2, 3, 5]) {
      const script = generateScript(WORKFLOW, { stopBefore: step });

      expect(afterMark(script, step), String(step)).toStrictEqual([
        'await inspectPage(close, page1, null);',
      ]);
    }
  });

  it('looks at the opener page when the step opens a tab that does not exist yet', () => {
    const opened: RecordingEvent = {
      kind: 'page-opened',
      offsetMs: 300,
      pageId: 'page2',
      openerPageId: 'page1',
      cause: 'action',
      url: 'https://x.test/popup',
    };
    const recording = recordingOf([GOTO, clickAt(200, 'Open'), opened]);

    const script = generateScript(recording, { stopBefore: 2 });

    expect(afterMark(script, 2)).toStrictEqual([
      'await inspectPage(close, page1, null);',
    ]);
  });

  it('refuses a step that does not exist', () => {
    const recording = recordingOf([GOTO, clickAt(100, 'A')]);

    for (const stopBefore of [-1, 2, 0.5, Number.NaN]) {
      expect(() => generateScript(recording, { stopBefore })).toThrow(
        RangeError,
      );
    }
  });
});
