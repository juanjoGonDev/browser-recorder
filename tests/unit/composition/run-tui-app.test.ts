import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';

import type { ComposedServices } from '../../../src/composition/create-app-services.ts';
import {
  runTuiApp,
  type TuiAppContext,
  type TuiAppDeps,
} from '../../../src/composition/run-tui-app.ts';
import { NOT_INTERACTIVE_MESSAGE } from '../../../src/tui/adapters/node-terminal.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { initialState } from '../../../src/tui/domain/app-reducer.ts';
import type { AppState } from '../../../src/tui/domain/app-state.ts';
import { validEntry } from '../../support/tui-fixtures.ts';
import type { TuiSessionDeps } from '../../../src/tui/application/tui-session.ts';

/** A long error: the notice only fits from a few rows above the minimum. */
const ICLOUD_ERROR = `EACCES: permission denied, scandir '/Users/ana/Library/Mobile Documents/com~apple~CloudDocs/Documentos/Gestión electrónica/browser-recorder/recordings/${'carpeta/'.repeat(8)}'`;

class FakeStream extends EventEmitter {
  isTTY: boolean | undefined;
  columns = 100;
  rows = 30;
  readonly written: string[] = [];
  constructor(isTty: boolean) {
    super();
    this.isTTY = isTty;
  }
  setRawMode = vi.fn();
  resume = vi.fn();
  pause = vi.fn();
  write(text: string): boolean {
    this.written.push(text);
    return true;
  }
}

class FakeProcess extends EventEmitter {
  readonly errors: string[] = [];
  readonly exitCodes: number[] = [];
  readonly stderr = {
    write: (text: string): boolean => {
      this.errors.push(text);
      return true;
    },
  };
  exit(code: number): void {
    this.exitCodes.push(code);
  }
}

function setup(
  options: {
    isTty?: boolean;
    nodeVersion?: string;
    session?: (deps: TuiSessionDeps) => Promise<void>;
    relaunch?: TuiAppDeps['relaunch'];
  } = {},
) {
  const input = new FakeStream(options.isTty ?? true);
  const output = new FakeStream(options.isTty ?? true);
  const proc = new FakeProcess();
  const persist = vi.fn(() => Promise.resolve());
  const services = {
    persistActiveRecording: persist,
  } as unknown as ComposedServices;
  const createServices = vi.fn((_context: TuiAppContext) => services);
  const sessions: TuiSessionDeps[] = [];
  const deps: TuiAppDeps = {
    nodeVersion: options.nodeVersion ?? '22.19.0',
    input,
    output,
    process: proc,
    env: {},
    createServices,
    ...(options.relaunch === undefined ? {} : { relaunch: options.relaunch }),
    runSession: (session) => {
      sessions.push(session);
      return options.session?.(session) ?? Promise.resolve();
    },
  };
  return { deps, proc, persist, createServices, sessions, services };
}

function noticeOf(
  calls: readonly (readonly [TuiAppContext])[],
): TuiAppContext['notice'] {
  const [call] = calls as readonly (readonly [TuiAppContext] | undefined)[];
  if (call === undefined) throw new Error('createServices was not called');
  return call[0].notice;
}

describe('src/composition/run-tui-app.ts', () => {
  it('refuses a pipe with the interactive-terminal message and exits 1', async () => {
    const { deps, proc, createServices, sessions } = setup({ isTty: false });
    expect(await runTuiApp(deps)).toBe(1);
    expect(proc.errors).toStrictEqual([`${NOT_INTERACTIVE_MESSAGE}\n`]);
    expect(createServices).not.toHaveBeenCalled();
    expect(sessions).toHaveLength(0);
  });

  it('refuses an old Node before building anything', async () => {
    const { deps, proc, createServices } = setup({ nodeVersion: '18.0.0' });
    expect(await runTuiApp(deps)).toBe(1);
    expect(proc.errors[0]).toMatch(
      /Node\.js \^22\.19\.0 \|\| >=24\.5\.0; found 18\.0\.0/u,
    );
    expect(createServices).not.toHaveBeenCalled();
  });

  it('refuses Node 22.18, below the CA list API', async () => {
    const { deps, proc, createServices } = setup({ nodeVersion: '22.18.0' });
    expect(await runTuiApp(deps)).toBe(1);
    expect(proc.errors[0]).toMatch(
      /Node\.js \^22\.19\.0 \|\| >=24\.5\.0; found 22\.18\.0/u,
    );
    expect(createServices).not.toHaveBeenCalled();
  });

  it('runs the session on the services and returns 0 after the user quits', async () => {
    const { deps, sessions, services } = setup();
    expect(await runTuiApp(deps)).toBe(0);
    expect(sessions).toHaveLength(1);
    expect(sessions[0]?.services).toBe(services);
  });

  it('saves the live recording before leaving on Ctrl+C from outside', async () => {
    const { deps, proc, persist } = setup({
      session: (session) => {
        session.terminal.enter();
        proc.emit('SIGINT');
        return Promise.resolve();
      },
    });
    await runTuiApp(deps);
    await vi.waitFor(() => {
      expect(proc.exitCodes).toStrictEqual([130]);
    });
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('saves the live recording and leaves with 129 when the terminal is closed', async () => {
    const { deps, proc, persist } = setup({
      session: () => {
        proc.emit('SIGHUP');
        return Promise.resolve();
      },
    });
    await runTuiApp(deps);
    await vi.waitFor(() => {
      expect(proc.exitCodes).toStrictEqual([129]);
    });
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('stops listening for SIGHUP once the session is over', async () => {
    const { deps, proc } = setup();
    await runTuiApp(deps);
    expect(proc.listenerCount('SIGHUP')).toBe(0);
  });

  it('wires a notice probe that agrees with the frame it draws at every size', async () => {
    const { deps, sessions } = setup();
    await runTuiApp(deps);
    const [session] = sessions as readonly (TuiSessionDeps | undefined)[];
    if (session === undefined) throw new Error('no session');
    const state: AppState = {
      ...initialState(),
      screen: {
        kind: 'library',
        entries: [validEntry('demo', 'Demo'), validEntry('two', 'Two')],
        cursor: { selected: 0, top: 0 },
        mode: { kind: 'browse' },
        error: ICLOUD_ERROR,
        certificateNotice:
          'https://secure.test asked for a client certificate.',
        timing: RECORDED_TIMING,
      },
    };
    const shown: boolean[] = [];
    for (let rows = 8; rows <= 24; rows += 1) {
      const size = { columns: 40, rows };
      const frame = session.renderFrame(state, size);
      const isShown = session.isNoticeDrawn(state, size);
      expect(isShown, `rows ${String(rows)}`).toBe(
        /secure|requested|asked|Import one/u.test(frame),
      );
      shown.push(isShown);
    }
    // Rows 8 and 9 are too small for any frame; the notice must also be
    // missing, then show, in the sizes above them.
    expect(shown.slice(2)).toContain(true);
    expect(shown.slice(2)).toContain(false);
    expect(session.isNoticeDrawn(state, { columns: 100, rows: 30 })).toBe(true);
  });

  it('draws colored frames only when the environment allows color', async () => {
    const sizes = { columns: 80, rows: 24 };
    const colored = setup();
    await runTuiApp(colored.deps);
    const plain = setup();
    await runTuiApp({ ...plain.deps, env: { NO_COLOR: '1' } });
    const frameOf = (session: TuiSessionDeps | undefined): string =>
      session?.renderFrame(
        {
          screen: { kind: 'main-menu', selected: 0 },
          nowMs: 0,
          listRows: 10,
          linuxHint: null,
          isBrowserAvailable: true,
          isBundledMissing: false,
          detectedBrowsers: [],
          isQuitting: false,
        },
        sizes,
      ) ?? '';
    expect(frameOf(colored.sessions[0])).toMatch(/\u001b\[\d+m/u);
    expect(frameOf(plain.sessions[0])).not.toMatch(/\u001b\[\d+m/u);
  });

  describe('legacy provider relaunch', () => {
    it('returns the child exit code and builds nothing in this process', async () => {
      const relaunch = vi.fn(() =>
        Promise.resolve({ kind: 'exited', exitCode: 3 } as const),
      );
      const { deps, createServices, sessions } = setup({ relaunch });
      expect(await runTuiApp(deps)).toBe(3);
      expect(createServices).not.toHaveBeenCalled();
      expect(sessions).toHaveLength(0);
    });

    it('runs in-process when the relaunch was skipped', async () => {
      const relaunch = vi.fn(() =>
        Promise.resolve({ kind: 'skipped' } as const),
      );
      const { deps, sessions } = setup({ relaunch });
      expect(await runTuiApp(deps)).toBe(0);
      expect(sessions).toHaveLength(1);
    });

    it('remembers a failed spawn so only the legacy failure shows the notice', async () => {
      const relaunch = vi.fn(() =>
        Promise.resolve({ kind: 'spawn-failed' } as const),
      );
      const { deps, createServices } = setup({ relaunch });
      expect(await runTuiApp(deps)).toBe(0);
      const notice = noticeOf(createServices.mock.calls);
      expect(notice.noticeFor('legacy-provider-unavailable')).toMatch(
        /legacy provider/u,
      );
      expect(notice.noticeFor('certificate-expired')).toBeNull();
    });

    it('never relaunches a terminal that failed the startup checks', async () => {
      const relaunch = vi.fn(() =>
        Promise.resolve({ kind: 'skipped' } as const),
      );
      const { deps } = setup({ isTty: false, relaunch });
      expect(await runTuiApp(deps)).toBe(1);
      expect(relaunch).not.toHaveBeenCalled();
    });

    it('leaves the notice silent when no relaunch is configured', async () => {
      const { deps, createServices } = setup();
      await runTuiApp(deps);
      const notice = noticeOf(createServices.mock.calls);
      expect(notice.noticeFor('legacy-provider-unavailable')).toBeNull();
    });
  });
});
