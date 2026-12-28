#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { createProcessInterruptSignals } from './cli/adapters/process-interrupt-signals.ts';
import { createReadlineDialogAsker } from './cli/adapters/readline-dialog-asker.ts';
import { createStreamOutput } from './cli/adapters/stream-output.ts';
import {
  createProductionReplayCommandServices,
  createProductionServices,
  resolveProductionPaths,
  serveProductionMcp,
} from './composition/create-production-services.ts';
import { dialogAskerOption } from './composition/dialog-asker-option.ts';
import { dispatchEntry } from './composition/dispatch-entry.ts';
import { readPackageVersion } from './composition/package-version.ts';
import { runCliApp } from './composition/run-cli-app.ts';
import { relaunchTui } from './composition/relaunch-tui.ts';
import { serveProductionAutomation } from './composition/serve-production-automation.ts';
import { runTuiApp } from './composition/run-tui-app.ts';
import { runTui } from './tui/application/tui-session.ts';

const EXIT_FAILURE = 1;
const FIRST_ARGUMENT = 2;

function productionOptions() {
  return {
    paths: resolveProductionPaths(import.meta.url),
    isHeadless: process.env['BROWSER_RECORDER_HEADLESS'] === '1',
  };
}

function runTuiFromProcess(): Promise<number> {
  return runTuiApp({
    nodeVersion: process.versions.node,
    input: process.stdin,
    output: process.stdout,
    process,
    env: process.env,
    createServices: ({ notice }) =>
      createProductionServices({
        ...productionOptions(),
        relaunchNotice: notice,
      }),
    relaunch: () => relaunchTui({ spawn, process }),
    runSession: runTui,
  });
}

function packageVersion(): string {
  return readPackageVersion(import.meta.url, {
    readText: (file) => readFileSync(file, 'utf8'),
    exists: existsSync,
  });
}

function runCliFromProcess(argv: readonly string[]): Promise<number> {
  const signals = createProcessInterruptSignals({
    source: process,
    platform: process.platform,
  });
  return runCliApp(argv, {
    nodeVersion: process.versions.node,
    output: createStreamOutput({
      stdout: process.stdout,
      stderr: process.stderr,
      env: process.env,
    }),
    signals,
    ...dialogAskerOption(process, () =>
      createReadlineDialogAsker({
        input: process.stdin,
        output: process.stderr,
      }),
    ),
    version: packageVersion,
    createServices: () =>
      createProductionReplayCommandServices(productionOptions()),
    serve: (command) =>
      serveProductionAutomation(command, productionOptions(), {
        output: createStreamOutput({
          stdout: process.stdout,
          stderr: process.stderr,
          env: process.env,
        }),
        signals,
      }),
    serveMcp: () =>
      serveProductionMcp(productionOptions(), {
        serverVersion: packageVersion(),
        input: process.stdin,
        output: process.stdout,
        signals,
      }),
  });
}

function run(): Promise<number> {
  return dispatchEntry(process.argv.slice(FIRST_ARGUMENT), {
    runTui: runTuiFromProcess,
    runCli: runCliFromProcess,
  });
}

const exitCode = await run().catch((error: unknown) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : String(error)}\n`,
  );
  return EXIT_FAILURE;
});
// Patchright or timers may still hold the event loop: leave on purpose.
process.exit(exitCode);
