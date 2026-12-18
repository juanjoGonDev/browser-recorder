const NO_ARGUMENTS = 0;

export interface EntryRunners {
  /** The interactive recorder; the only path that may relaunch. */
  readonly runTui: () => Promise<number>;
  readonly runCli: (argv: readonly string[]) => Promise<number>;
}

/** No arguments open the interactive recorder; any argument is a command. */
export function dispatchEntry(
  argv: readonly string[],
  runners: EntryRunners,
): Promise<number> {
  return argv.length === NO_ARGUMENTS ? runners.runTui() : runners.runCli(argv);
}
