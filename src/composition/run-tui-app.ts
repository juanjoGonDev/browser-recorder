import { assertSupportedNode } from '../environment-setup/domain/assert-supported-node.ts';
import { isColorEnabled } from '../shared/domain/terminal-text.ts';
import {
  createNodeTerminal,
  interactiveTerminalProblem,
  type InputStream,
  type OutputStream,
  type ProcessLike,
} from '../tui/adapters/node-terminal.ts';
import { createNodeTimers } from '../tui/adapters/node-timers.ts';
import type { TuiSessionDeps } from '../tui/application/tui-session.ts';
import {
  createFrameRenderer,
  createNoticeProbe,
} from '../tui/render/render-frame.ts';
import type { ComposedServices } from './create-app-services.ts';
import { exitAfterSaving } from './exit-after-saving.ts';
import {
  createRelaunchNotice,
  type RelaunchNotice,
  type RelaunchOutcome,
} from './relaunch-tui.ts';

const EXIT_FAILURE = 1;
const EXIT_OK = 0;
/** 128 plus signal 1, as a shell reports a process ended by SIGHUP. */
const EXIT_CODE_SIGHUP = 129;
/**
 * A recording is saved and a replay cancelled when the process is cut short.
 * A replay needs its abort grace and its forced kill (3 s and 2 s), then time
 * to write its log.
 */
const SAVE_DEADLINE_MS = 8000;

/** What the services may need to know about how this process was started. */
export interface TuiAppContext {
  readonly notice: RelaunchNotice;
}

export interface TuiAppDeps {
  /** `process.versions.node`. */
  readonly nodeVersion: string;
  readonly input: InputStream;
  readonly output: OutputStream;
  readonly process: ProcessLike;
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Called only once the terminal and Node were accepted. */
  readonly createServices: (context: TuiAppContext) => ComposedServices;
  /** Restarts the process with the legacy provider; absent means never. */
  readonly relaunch?: () => Promise<RelaunchOutcome>;
  /** `runTui`; injected so the wiring is testable without a screen. */
  readonly runSession: (deps: TuiSessionDeps) => Promise<void>;
}

/** The checks that need no browser and no files: exit before any setup. */
function startupProblem(deps: TuiAppDeps): string | null {
  try {
    assertSupportedNode(deps.nodeVersion);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return interactiveTerminalProblem({
    input: deps.input,
    output: deps.output,
  });
}

/** Opens the interactive recorder and returns the exit code when it quits. */
export async function runTuiApp(deps: TuiAppDeps): Promise<number> {
  const problem = startupProblem(deps);
  if (problem !== null) {
    deps.process.stderr.write(`${problem}\n`);
    return EXIT_FAILURE;
  }
  const notice = createRelaunchNotice();
  const outcome = await deps.relaunch?.();
  if (outcome?.kind === 'exited') return outcome.exitCode;
  if (outcome?.kind === 'spawn-failed') notice.rememberSpawnFailure();
  const services = deps.createServices({ notice });
  const leave = exitAfterSaving({
    persist: () => services.persistActiveRecording(),
    exit: (code) => deps.process.exit(code),
    deadlineMs: SAVE_DEADLINE_MS,
  });
  // The terminal adapter guards SIGINT and SIGTERM; a closed terminal or a
  // dropped SSH session sends SIGHUP, which Node answers by ending the process
  // unless it is handled. Windows emulates it on console close, so listening
  // is harmless there.
  const onHangUp = (): void => {
    leave(EXIT_CODE_SIGHUP);
  };
  deps.process.on('SIGHUP', onHangUp);
  try {
    await startSession(deps, services, leave);
  } finally {
    deps.process.off('SIGHUP', onHangUp);
  }
  return EXIT_OK;
}

function startSession(
  deps: TuiAppDeps,
  services: ComposedServices,
  leave: (code: number) => void,
): Promise<void> {
  return deps.runSession({
    services,
    terminal: createNodeTerminal({
      input: deps.input,
      output: deps.output,
      // Ctrl+C from outside, SIGTERM or a crash save the recording and cancel the replay first.
      process: {
        on: (event, listener) => deps.process.on(event, listener),
        off: (event, listener) => deps.process.off(event, listener),
        stderr: deps.process.stderr,
        exit: leave,
      },
    }),
    timers: createNodeTimers(),
    renderFrame: createFrameRenderer(isColorEnabled(deps.env)),
    isNoticeDrawn: createNoticeProbe(isColorEnabled(deps.env)),
  });
}
