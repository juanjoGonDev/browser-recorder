import { describe, expect, it } from 'vitest';

import { inspectionOutcome } from '../../../src/composition/mcp-inspect.ts';
import {
  applyExit,
  applyMessage,
  createReplayProgress,
  type ReplayProgress,
} from '../../../src/replay/domain/replay-progress.ts';
import { parseProgressLine } from '../../../src/replay/domain/parse-progress-line.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { clickAt, passwordFill } from '../../support/tui-fixtures.ts';

const TYPED = 'hunter2-secret';
const RECORDING = recordingOf([
  { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://x.test/' },
  passwordFill(100, TYPED),
  clickAt(200, 'Send'),
]);
const OFFSETS = [0, 100, 200];

const PAGE = {
  url: 'https://x.test/cart?token=abc&email=a@b.test#frag',
  isScoped: false,
  snapshot: `- textbox "Code"\n- text: ${TYPED} appears\n- button "Send"`,
  candidates: [
    {
      tag: 'button',
      role: 'button',
      name: `Send ${TYPED}`,
      text: 'Send',
      testId: null,
      isDisabled: false,
      data: [['data-id', '7']],
      locators: [{ locator: 'getByText("Send", { exact: true })', matches: 1 }],
    },
  ],
  groups: [
    { selector: 'li.slot', count: 3, samples: ['a', 'b', 'c'], matches: 3 },
  ],
};

function foldLines(lines: readonly string[]): ReplayProgress {
  return lines.reduce(
    (progress, line) => applyMessage(progress, parseProgressLine(line)),
    createReplayProgress(OFFSETS),
  );
}

function inspectedProgress(page: unknown = PAGE): ReplayProgress {
  return applyExit(
    foldLines([
      '::step 0 1',
      '::step 1 100',
      `::inspect ${JSON.stringify(page)}`,
    ]),
    0,
    false,
  );
}

const CONTEXT = { recording: RECORDING, inputs: {}, stopBefore: 2 };

describe('src/composition/mcp-inspect.ts', () => {
  it('shows the page the script read, with the address reduced to origin and path', () => {
    const outcome = inspectionOutcome(inspectedProgress(), CONTEXT);

    expect(outcome).toMatchObject({
      isReached: true,
      step: 2,
      url: 'https://x.test/cart',
      isScoped: false,
      groups: [
        { selector: 'li.slot', count: 3, samples: ['a', 'b', 'c'], matches: 3 },
      ],
    });
  });

  it('keeps the data attributes as named values', () => {
    const outcome = inspectionOutcome(inspectedProgress(), CONTEXT);

    expect(outcome).toMatchObject({
      candidates: [{ data: [{ name: 'data-id', value: '7' }] }],
    });
  });

  it('redacts a typed value wherever it shows up in the text', () => {
    const outcome = inspectionOutcome(inspectedProgress(), CONTEXT);

    expect(JSON.stringify(outcome)).not.toContain(TYPED);
  });

  it('redacts a string input the client supplied', () => {
    const page = { ...PAGE, snapshot: '- text: Welcome back, Maria Lopez' };

    const outcome = inspectionOutcome(inspectedProgress(page), {
      ...CONTEXT,
      inputs: { who: 'Maria Lopez' },
    });

    expect(JSON.stringify(outcome)).not.toContain('Maria Lopez');
  });

  it('bounds what a hostile page can make it hold', () => {
    const many = Array.from({ length: 80 }, () => PAGE.candidates[0]);
    const groups = Array.from({ length: 40 }, () => PAGE.groups[0]);
    const page = {
      ...PAGE,
      candidates: many,
      groups,
      snapshot: 'x'.repeat(40_000),
    };

    const outcome = inspectionOutcome(inspectedProgress(page), CONTEXT);

    expect(outcome).toMatchObject({ isReached: true });
    if (!outcome.isReached) return;
    expect(outcome.candidates).toHaveLength(50);
    expect(outcome.groups).toHaveLength(20);
    expect(outcome.snapshot.length).toBeLessThanOrEqual(16 * 1024);
  });

  it('replaces control characters of a page text', () => {
    const page = { ...PAGE, snapshot: '- text: a\u001B[31mred' };

    const outcome = inspectionOutcome(inspectedProgress(page), CONTEXT);

    expect(outcome.isReached && outcome.snapshot).not.toContain('\u001B');
  });

  it('says the page could not be read when the script printed something else', () => {
    const progress = applyExit(foldLines(['::inspect {"url":3}']), 0, false);

    expect(inspectionOutcome(progress, CONTEXT)).toMatchObject({
      isReached: false,
      reason: 'failed',
    });
  });

  it('reports a step in a branch the run did not take as skipped', () => {
    const progress = applyExit(
      foldLines(['::step 0 1', '::skip 2 2']),
      0,
      false,
    );

    expect(inspectionOutcome(progress, CONTEXT)).toMatchObject({
      isReached: false,
      reason: 'skipped',
      step: 2,
    });
  });

  it('reports the step that broke the run on its way, redacted', () => {
    const progress = applyExit(
      foldLines([
        '::step 0 1',
        '::step 1 100',
        `::error 1 ${JSON.stringify(`Could not fill ${TYPED}`)}`,
      ]),
      1,
      false,
    );

    const outcome = inspectionOutcome(progress, CONTEXT);

    expect(outcome).toMatchObject({
      isReached: false,
      reason: 'failed',
      failedStep: { index: 1 },
    });
    expect(JSON.stringify(outcome)).not.toContain(TYPED);
  });

  it('reports a cancelled run as cancelled', () => {
    const progress = applyExit(foldLines(['::step 0 1']), null, true);

    expect(inspectionOutcome(progress, CONTEXT)).toMatchObject({
      isReached: false,
      reason: 'cancelled',
    });
  });

  it('reports a run that ended without reaching the step or failing', () => {
    const progress = applyExit(foldLines(['::step 0 1']), 0, false);

    expect(inspectionOutcome(progress, CONTEXT)).toMatchObject({
      isReached: false,
      reason: 'never-ran',
    });
  });
});
