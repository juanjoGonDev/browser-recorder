import type { DialogAsker } from '../cli/application/ports/dialog-asker.ts';

export interface TerminalStreams {
  readonly stdin: { readonly isTTY?: boolean | undefined };
  readonly stdout: { readonly isTTY?: boolean | undefined };
}

export function dialogAskerOption(
  streams: TerminalStreams,
  create: () => DialogAsker,
): { readonly dialogAsker?: DialogAsker } {
  const isInteractive =
    streams.stdin.isTTY === true && streams.stdout.isTTY === true;
  return isInteractive ? { dialogAsker: create() } : {};
}
