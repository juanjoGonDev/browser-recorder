import {
  RECORDED_TIMING,
  humanTiming,
  type ReplayTiming,
} from '../../shared/domain/replay-timing.ts';
import { interpretServeFlags, type ServeCommand } from './interpret-serve.ts';
import { parseDelayRange } from './parse-delay-range.ts';
import { parseInputPairs, type InputPair } from './parse-input-pairs.ts';

export interface RawFlags {
  readonly isRandom: boolean;
  /** The text after `-d`/`--delay`, `null` when the flag was not given. */
  readonly delay: string | null;
  readonly isHeadless: boolean;
  readonly isJson: boolean;
  readonly isHelp: boolean;
  readonly isVersion: boolean;
  /** Every `--input` in order, as written. */
  readonly inputs: readonly string[];
  /** The `--input-file` path, `-` for standard input; `null` without one. */
  readonly inputFile: string | null;
  readonly host: string | null;
  readonly port: string | null;
  readonly publish: readonly string[];
}

/** What a replay was given for its inputs; the recording types them later. */
export interface SuppliedInputs {
  readonly pairs: readonly InputPair[];
  readonly file: string | null;
}

/** What the tokenizer made of argv: tokens, or the reason it refused them. */
export type ParsedArguments =
  | {
      readonly kind: 'parsed';
      readonly positionals: readonly string[];
      readonly flags: RawFlags;
    }
  | { readonly kind: 'rejected'; readonly message: string };

export type CliCommand =
  | { readonly kind: 'help' }
  | { readonly kind: 'version' }
  | { readonly kind: 'usage-error'; readonly message: string }
  | { readonly kind: 'mcp' }
  | ({ readonly kind: 'serve' } & ServeCommand)
  | {
      readonly kind: 'replay';
      readonly query: string;
      readonly timing: ReplayTiming;
      readonly isHeadless: boolean;
      readonly isJson: boolean;
      readonly inputs: SuppliedInputs;
    };

const REPLAY_COMMAND = 'replay';
const MCP_COMMAND = 'mcp';
const SERVE_COMMAND = 'serve';

function usageError(message: string): CliCommand {
  return { kind: 'usage-error', message };
}

/** `-d` alone implies human timing; neither flag keeps the recorded one. */
function timingOf(flags: RawFlags): ReplayTiming | CliCommand {
  if (flags.delay !== null) {
    const parsed = parseDelayRange(flags.delay);
    return parsed.kind === 'ok'
      ? humanTiming(parsed.range)
      : usageError(parsed.message);
  }
  return flags.isRandom ? humanTiming() : RECORDED_TIMING;
}

function isTiming(value: ReplayTiming | CliCommand): value is ReplayTiming {
  return value.kind === 'recorded' || value.kind === 'human';
}

function interpretReplay(
  positionals: readonly string[],
  flags: RawFlags,
): CliCommand {
  const [, query, extra] = positionals;
  if (query === undefined) {
    return usageError('Missing argument: replay needs a <name|slug>.');
  }
  if (extra !== undefined) return usageError(`Unexpected argument "${extra}".`);
  const timing = timingOf(flags);
  if (!isTiming(timing)) return timing;
  const pairs = parseInputPairs(flags.inputs);
  if (pairs.kind === 'invalid') return usageError(pairs.message);
  return {
    kind: 'replay',
    query,
    timing,
    isHeadless: flags.isHeadless,
    isJson: flags.isJson,
    inputs: { pairs: pairs.pairs, file: flags.inputFile },
  };
}

function hasServeOption(flags: RawFlags): boolean {
  return flags.host !== null || flags.port !== null || flags.publish.length > 0;
}

function hasReplayOption(flags: RawFlags): boolean {
  return (
    flags.isRandom ||
    flags.delay !== null ||
    flags.isHeadless ||
    flags.isJson ||
    flags.inputs.length > 0 ||
    flags.inputFile !== null
  );
}

function interpretServe(
  positionals: readonly string[],
  flags: RawFlags,
): CliCommand {
  const [, extra] = positionals;
  if (extra !== undefined) return usageError(`Unexpected argument "${extra}".`);
  if (hasReplayOption(flags)) {
    return usageError('serve takes only --host, --port and --publish.');
  }
  const serve = interpretServeFlags(flags);
  return 'error' in serve
    ? usageError(serve.error)
    : { kind: 'serve', ...serve };
}

/** Replay options would be silently ignored: refuse them instead. */
function interpretMcp(
  positionals: readonly string[],
  flags: RawFlags,
): CliCommand {
  const [, extra] = positionals;
  if (extra !== undefined) return usageError(`Unexpected argument "${extra}".`);
  return hasReplayOption(flags) || hasServeOption(flags)
    ? usageError('mcp takes no options: each replay call says how to run.')
    : { kind: 'mcp' };
}

/** Turns tokens into one command; every mistake is a usage error. */
export function interpretArguments(parsed: ParsedArguments): CliCommand {
  if (parsed.kind === 'rejected') return usageError(parsed.message);
  const { positionals, flags } = parsed;
  if (flags.isHelp) return { kind: 'help' };
  if (flags.isVersion) return { kind: 'version' };
  const [command] = positionals;
  if (command === undefined) {
    return usageError('Missing command: use "replay <name|slug>" or "mcp".');
  }
  if (command === MCP_COMMAND) return interpretMcp(positionals, flags);
  if (command === SERVE_COMMAND) return interpretServe(positionals, flags);
  if (command !== REPLAY_COMMAND) {
    return usageError(`Unknown command "${command}".`);
  }
  return hasServeOption(flags)
    ? usageError('--host, --port and --publish belong to serve.')
    : interpretReplay(positionals, flags);
}
