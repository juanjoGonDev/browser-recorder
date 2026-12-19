import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { runNodeModule, type NodeRun } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const HEADLESS = { BROWSER_RECORDER_HEADLESS: '1' };
const FIRST_PAGE: RecordingEvent = {
  kind: 'page-opened',
  offsetMs: 0,
  pageId: 'page1',
  openerPageId: null,
  cause: 'user',
  url: 'about:blank',
};

function confirmClick(offsetMs: number): RecordingEvent {
  return {
    kind: 'click',
    offsetMs,
    pageId: 'page1',
    target: {
      locator: { kind: 'css', selector: '#confirm-delete' },
      nth: null,
      framePath: [],
      description: 'Confirm delete',
    },
    button: 'left',
    modifiers: [],
  };
}

function confirmDialog(
  offsetMs: number,
  ordinal: number,
  action: 'accept' | 'dismiss' | null,
): RecordingEvent {
  return {
    kind: 'dialog',
    offsetMs,
    pageId: 'page1',
    dialogType: 'confirm',
    message: 'Delete it?',
    defaultValue: '',
    ordinal,
    action,
    promptText: null,
  };
}

describe('generated script dialogs against the fixture site', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('dialog-answers-');
  });

  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  function execute(
    events: readonly RecordingEvent[],
    extra: {
      env?: Record<string, string>;
      reply?: { afterOutput: string; text: string };
    } = {},
  ): Promise<NodeRun> {
    const open: RecordingEvent = {
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url: server.urlFor('prompt-dialog.html'),
    };
    return runNodeModule(
      generateScript(recordingOf([FIRST_PAGE, open, ...events])),
      {
        directory: scratch,
        env: { ...HEADLESS, ...extra.env },
        shouldCloseStdin: false,
        ...(extra.reply === undefined ? {} : { reply: extra.reply }),
      },
    );
  }

  it('fails and names the dialog when no answer was recorded', async () => {
    const run = await execute([confirmClick(100), confirmDialog(200, 1, null)]);
    expect(run.stdout).toMatch(/^::error \d+ .*confirm dialog .*Delete it\?/mu);
    expect(run.stdout).toContain('has no recorded answer');
    expect(run.exitCode).toBe(1);
  });

  it('does not lend the next dialog its answer to the one that has none', async () => {
    const run = await execute([
      confirmClick(100),
      confirmClick(150),
      confirmDialog(200, 2, 'accept'),
    ]);
    expect(run.stdout).toContain(
      '(number 1 on its tab) has no recorded answer',
    );
    expect(run.exitCode).toBe(1);
  });

  it('answers a dialog by its number when an earlier one has an answer', async () => {
    const run = await execute([
      confirmClick(100),
      confirmClick(150),
      confirmDialog(200, 1, 'dismiss'),
      confirmDialog(250, 2, 'accept'),
    ]);
    expect(run.stdout).not.toContain('::error');
    expect(run.exitCode).toBe(0);
  });

  it('asks the parent and uses the answer it sends over stdin', async () => {
    const run = await execute(
      [confirmClick(100), confirmDialog(200, 1, null)],
      {
        env: { BROWSER_RECORDER_ASK_DIALOGS: '1' },
        reply: {
          afterOutput: '::dialog 1 ',
          text: 'dialog 1 {"action":"accept","promptText":null}\n',
        },
      },
    );
    expect(run.stdout).toContain(
      '::dialog 1 {"dialogType":"confirm","message":"Delete it?","defaultValue":""}',
    );
    expect(run.stdout).not.toContain('::error');
    expect(run.exitCode).toBe(0);
  });

  it('does not ask unless the parent said it can answer', async () => {
    const run = await execute(
      [confirmClick(100), confirmDialog(200, 1, null)],
      {
        env: { BROWSER_RECORDER_ASK_DIALOGS: '' },
      },
    );
    expect(run.stdout).not.toContain('::dialog ');
    expect(run.exitCode).toBe(1);
  });
});
