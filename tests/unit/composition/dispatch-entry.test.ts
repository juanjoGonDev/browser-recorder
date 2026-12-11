import { describe, expect, it, vi } from 'vitest';

import { dispatchEntry } from '../../../src/composition/dispatch-entry.ts';
import { runTuiApp } from '../../../src/composition/run-tui-app.ts';

function setup() {
  const relaunch = vi.fn(() =>
    Promise.resolve({ kind: 'exited', exitCode: 5 } as const),
  );
  const runCli = vi.fn((_argv: readonly string[]) => Promise.resolve(7));
  const runTui = (): Promise<number> =>
    runTuiApp({
      nodeVersion: '22.19.0',
      input: { isTTY: true, on: vi.fn(), off: vi.fn() } as never,
      output: { isTTY: true } as never,
      process: {} as never,
      env: {},
      createServices: () => ({}) as never,
      relaunch,
      runSession: () => Promise.resolve(),
    });
  return { relaunch, runCli, runTui };
}

describe('dispatchEntry', () => {
  it('runs the command and never relaunches for a subcommand', async () => {
    const { relaunch, runCli, runTui } = setup();
    expect(await dispatchEntry(['replay', 'demo'], { runTui, runCli })).toBe(7);
    expect(runCli).toHaveBeenCalledWith(['replay', 'demo']);
    expect(relaunch).not.toHaveBeenCalled();
  });

  it('opens the TUI, and so relaunches, when there is no argument', async () => {
    const { relaunch, runCli, runTui } = setup();
    expect(await dispatchEntry([], { runTui, runCli })).toBe(5);
    expect(relaunch).toHaveBeenCalledTimes(1);
    expect(runCli).not.toHaveBeenCalled();
  });
});
