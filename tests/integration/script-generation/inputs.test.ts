import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import type { Target } from '../../../src/shared/domain/locator.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import type {
  FillValue,
  InputDeclaration,
} from '../../../src/shared/domain/recording-inputs.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import type { NodeRun } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const TODAY = '2026-12-10';
const STEP_MS = 200;
const INPUTS: readonly InputDeclaration[] = [
  { name: 'people', type: 'number', isRequired: true, isInteger: true },
  {
    name: 'from',
    type: 'date',
    isRequired: false,
    default: { kind: 'relative', days: 1 },
  },
  { name: 'q', type: 'string', isRequired: false, default: '' },
  { name: 'book', type: 'boolean', isRequired: false, default: false },
];

function css(selector: string): Target {
  return {
    locator: { kind: 'css', selector },
    nth: null,
    framePath: [],
    description: selector,
  };
}

function fill(
  order: number,
  selector: string,
  value: FillValue,
): RecordingEvent {
  return {
    kind: 'fill',
    offsetMs: order * STEP_MS,
    pageId: 'page1',
    target: css(selector),
    value,
    isSensitive: false,
  };
}

function click(order: number, selector: string): RecordingEvent {
  return {
    kind: 'click',
    offsetMs: order * STEP_MS,
    pageId: 'page1',
    target: css(selector),
    button: 'left',
    modifiers: [],
  };
}

function bookingSteps(server: FixtureServer): RecordingEvent[] {
  const page = server.urlFor('date-inputs.html');
  return [
    {
      kind: 'page-opened',
      offsetMs: 0,
      pageId: 'page1',
      openerPageId: null,
      cause: 'user',
      url: 'about:blank',
    },
    {
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url: { kind: 'template', text: `${page}?q={q}&from={from|dd/MM/yyyy}` },
    },
    fill(1, '#text-date', {
      kind: 'input',
      name: 'from',
      format: 'd MMMM yyyy',
      language: 'es',
    }),
    fill(2, '#native-date', { kind: 'input', name: 'from' }),
    fill(3, '#native-month', { kind: 'input', name: 'from' }),
    fill(4, '#people', { kind: 'template', text: '{people} people' }),
    {
      kind: 'if',
      offsetMs: 5 * STEP_MS,
      pageId: 'page1',
      condition: {
        predicate: { kind: 'input-is-true', name: 'book' },
        windowMs: 0,
      },
      then: [click(6, '#book')],
      else: [],
    },
    click(7, '#done'),
  ];
}

describe('generated script with inputs', () => {
  let server: FixtureServer;
  let scratch: string;
  let script: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('inputs-');
    script = generateScript(
      recordingOf(bookingSteps(server), { schemaVersion: 3, inputs: INPUTS }),
    );
  });

  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  function execute(env: Readonly<Record<string, string>>): Promise<NodeRun> {
    server.clearReports();
    return runNodeModule(script, {
      directory: scratch,
      env: {
        BROWSER_RECORDER_HEADLESS: '1',
        BROWSER_RECORDER_TODAY: TODAY,
        ...env,
      },
      shouldCloseStdin: false,
    });
  }

  it('fills a supplied input, a default and a formatted day into the page', async () => {
    const run = await execute({
      BROWSER_RECORDER_INPUTS: '{"people":"2","q":"a b&c/d","book":true}',
    });
    expect(run.stderr).toBe('');
    expect(run.exitCode).toBe(0);
    const reports = server.reports();
    expect(reports[0]).toBe('booked');
    expect(JSON.parse(reports[1] ?? '{}')).toStrictEqual({
      query: '?q=a%20b%26c%2Fd&from=11%2F12%2F2026',
      textDate: '11 de diciembre de 2026',
      nativeDate: '2026-12-11',
      month: '2026-12',
      people: '2 people',
    });
  });

  it('skips the branch of a false boolean input', async () => {
    const run = await execute({ BROWSER_RECORDER_INPUTS: '{"people":3}' });
    expect(run.exitCode).toBe(0);
    expect(server.reports()).toHaveLength(1);
    expect(server.reports()[0]).not.toBe('booked');
  });

  it('stops a hand run without a required input before any browser opens', async () => {
    const run = await execute({ BROWSER_RECORDER_INPUTS: '{"from":"+40000"}' });
    expect(run.exitCode).toBe(2);
    expect(run.stdout).toBe(
      '::error - "Input \\"people\\" is required. Input \\"from\\" must be a day written yyyy-MM-dd, today, +N or -N."\n',
    );
    expect(server.reports()).toStrictEqual([]);
  });
});
