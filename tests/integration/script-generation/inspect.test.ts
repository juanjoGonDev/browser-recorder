import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import { bookingRecording } from '../../support/booking-recording.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import type { NodeRun } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';
import { cssTarget } from '../../support/workflow-steps.ts';

const ENV = {
  BROWSER_RECORDER_HEADLESS: '1',
  BROWSER_RECORDER_TODAY: '2026-12-10',
  TZ: 'UTC',
  BROWSER_RECORDER_USER_DATA_DIR: '',
  BROWSER_RECORDER_REAL_KEYCHAIN: '',
};
const TYPED = 'typed-secret@example.test';
const PAUSE_MS = 100;
const MAX_LINE_BYTES = 64 * 1024;

interface Inspection {
  readonly url: string;
  readonly isScoped: boolean;
  readonly snapshot: string;
  readonly candidates: readonly {
    readonly tag: string;
    readonly role: string;
    readonly name: string;
    readonly text: string;
    readonly locators: readonly {
      readonly locator: string;
      readonly matches: number;
    }[];
  }[];
  readonly groups: readonly {
    readonly selector: string;
    readonly count: number;
    readonly samples: readonly string[];
    readonly matches: number;
  }[];
}

function inspectionOf(run: NodeRun): Inspection {
  const line = run.stdout
    .split('\n')
    .find((entry) => entry.startsWith('::inspect '));
  if (line === undefined) throw new Error(`No inspection in: ${run.stdout}`);
  return JSON.parse(line.slice('::inspect '.length)) as Inspection;
}

describe('a script that inspects the page before a step', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('inspect-');
  });

  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  function run(script: string): Promise<NodeRun> {
    return runNodeModule(script, {
      directory: scratch,
      env: ENV,
      shouldCloseStdin: false,
    });
  }

  it('groups the free slots and suggests how to find one', async () => {
    const recording = bookingRecording({
      url: server.urlFor(
        'booking-calendar.html?open=2026-12-15,2026-12-16,2026-12-17&full=2026-12-18',
      ),
    });

    const result = await run(generateScript(recording, { stopBefore: 2 }));

    const inspection = inspectionOf(result);
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toMatch(/^::step 2 /mu);
    expect(result.stdout).not.toContain('::done');
    expect(inspection.groups).toContainEqual({
      selector: 'button.slot',
      count: 4,
      samples: ['2026-12-15', '2026-12-16', '2026-12-17'],
      matches: 4,
    });
    expect(inspection.candidates.map((entry) => entry.text)).toContain(
      'Next month',
    );
    const next = inspection.candidates.find(
      (entry) => entry.text === 'Next month',
    );
    expect(next?.locators).toContainEqual({
      locator: 'getByRole("button", { name: "Next month", exact: true })',
      matches: 1,
    });
  });

  it('never shows what was typed, in the snapshot or anywhere else', async () => {
    const fill: RecordingEvent = {
      kind: 'fill',
      offsetMs: PAUSE_MS,
      pageId: 'page1',
      target: {
        locator: { kind: 'label', text: 'Username' },
        nth: null,
        framePath: [],
        description: 'Username',
      },
      value: TYPED,
      isSensitive: false,
    };
    const click: RecordingEvent = {
      kind: 'click',
      offsetMs: PAUSE_MS * 2,
      pageId: 'page1',
      target: cssTarget('#submit', 'Sign in'),
      button: 'left',
      modifiers: [],
    };
    const recording = recordingOf([
      {
        kind: 'goto',
        offsetMs: 0,
        pageId: 'page1',
        url: server.urlFor('form.html'),
      },
      fill,
      click,
    ]);

    const result = await run(generateScript(recording, { stopBefore: 2 }));

    expect(result.exitCode).toBe(0);
    expect(result.stdout).not.toContain(TYPED);
    expect(inspectionOf(result).snapshot).toContain('textbox "Username"');
    expect(Buffer.byteLength(result.stdout)).toBeLessThan(MAX_LINE_BYTES);
  });

  it('reads only the scope when one is given', async () => {
    const recording = bookingRecording({
      url: server.urlFor('booking-calendar.html?open=2026-12-15'),
    });

    const result = await run(
      generateScript(recording, {
        stopBefore: 2,
        scope: cssTarget('#slots', 'slots'),
      }),
    );

    const inspection = inspectionOf(result);
    expect(inspection.isScoped).toBe(true);
    expect(inspection.snapshot).toContain('2026-12-15');
    expect(inspection.snapshot).not.toContain('Next month');
  });
});
