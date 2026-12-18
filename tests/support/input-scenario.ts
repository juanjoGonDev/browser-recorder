import { rmSync } from 'node:fs';

import { scriptPrelude } from '../../src/script-generation/domain/script-prelude.ts';
import type { FixtureServer } from './fixture-server.ts';
import { startFixtureServer } from './fixture-server.ts';
import { runNodeModule } from './run-node-module.ts';
import { createScratchDir } from './scratch-root.ts';

export interface PageEvent {
  readonly kind: string;
  readonly ms: number;
  readonly detail: string;
}

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface ScenarioRun {
  /** Lines the script printed, step markers included. */
  readonly lines: readonly string[];
  /** Everything the script printed, for checks that nothing leaked. */
  readonly output: string;
  /** What the fixture page saw, in order. */
  readonly events: readonly PageEvent[];
}

export interface InputRig {
  readonly server: FixtureServer;
  readonly run: (
    scenario: string,
    env?: Readonly<Record<string, string>>,
  ) => Promise<ScenarioRun>;
  readonly close: () => Promise<void>;
}

const VIEWPORT = { width: 1280, height: 800 };
const ELEMENT_TIMEOUT_MS = 2000;
const HUMAN_DELAY = '50-100';

export const humanEnv = (seed: string): Record<string, string> => ({
  BROWSER_RECORDER_TIMING: 'human',
  BROWSER_RECORDER_HUMAN_DELAY: HUMAN_DELAY,
  BROWSER_RECORDER_SEED: seed,
});

// The runtime driving a real headless Chromium. `step` is what a generated
// script does for one input step: make the plan, wait for its slot, mark it
// and perform it.
function program(scenario: string): string {
  return `import { chromium } from 'patchright';
${scriptPrelude}
const browser = await chromium.launch({ headless: true, args: ['--site-per-process'] });
const context = await browser.newContext({ viewport: ${JSON.stringify(VIEWPORT)} });
const sessionMethods = [];
const newSession = context.newCDPSession.bind(context);
context.newCDPSession = async (target) => {
  const session = await newSession(target);
  const send = session.send.bind(session);
  session.send = (method, ...rest) => { sessionMethods.push(method); return send(method, ...rest); };
  return session;
};
const rt = createRuntime(context, { elementTimeoutMs: ${String(ELEMENT_TIMEOUT_MS)} });
const page = await context.newPage();
let stepNumber = 0;
async function step(plan, offsetMs = 0, flags = {}) {
  await rt.at(offsetMs, { ...flags, input: plan });
  rt.mark(stepNumber);
  stepNumber += 1;
  await plan.perform();
}
rt.start();
try {
${scenario}
} catch (error) {
  console.log('failed: ' + (error instanceof Error ? error.message : String(error)));
} finally {
  await browser.close();
}
`;
}

export function parseEvents(reports: readonly string[]): PageEvent[] {
  return reports.map((report) => {
    const [kind = '', ms = '0', ...rest] = report.split('|');
    return { kind, ms: Number(ms), detail: rest.join('|') };
  });
}

export function pointOf(event: PageEvent): Point {
  const [x = '0', y = '0'] = event.detail.split(',');
  return { x: Number(x), y: Number(y) };
}

export async function startInputRig(): Promise<InputRig> {
  const server = await startFixtureServer();
  const scratch = createScratchDir('human-input-');
  return {
    server,
    async run(scenario, env = humanEnv('7')) {
      server.clearReports();
      const result = await runNodeModule(program(scenario), {
        directory: scratch,
        shouldCloseStdin: false,
        env,
      });
      return {
        lines: result.stdout.split('\n').filter((line) => line !== ''),
        output: result.stdout + result.stderr,
        events: parseEvents(server.reports()),
      };
    },
    async close() {
      await server.close();
      rmSync(scratch, { recursive: true, force: true });
    },
  };
}
