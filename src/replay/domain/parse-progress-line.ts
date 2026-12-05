import { decodeRunMarker, type RunMarker } from './run-markers.ts';

export type ProgressMessage =
  | RunMarker
  | {
      readonly kind: 'step';
      readonly index: number;
      readonly elapsedMs: number | null;
    }
  | { readonly kind: 'done'; readonly elapsedMs: number | null }
  | {
      readonly kind: 'error';
      readonly index: number | null;
      readonly message: string;
    }
  | { readonly kind: 'warning'; readonly message: string }
  | { readonly kind: 'log'; readonly text: string };

const STEP_MARKER = /^::step (\d+)(?: (\d+))?$/;
const DONE_MARKER = /^::done(?: (\d+))?$/;
const ERROR_MARKER = /^::error (\d+|-) (.*)$/;
const WARN_MARKER = /^::warn (.*)$/;

function toNumberOrNull(digits: string | undefined): number | null {
  return digits === undefined ? null : Number(digits);
}

function decodeMessage(raw: string): string {
  try {
    const value: unknown = JSON.parse(raw);
    return typeof value === 'string' ? value : raw;
  } catch {
    return raw;
  }
}

function readStep(line: string): ProgressMessage | null {
  const step = STEP_MARKER.exec(line);
  if (step?.[1] === undefined) return null;
  return {
    kind: 'step',
    index: Number(step[1]),
    elapsedMs: toNumberOrNull(step[2]),
  };
}

function readDone(line: string): ProgressMessage | null {
  const done = DONE_MARKER.exec(line);
  return done === null
    ? null
    : { kind: 'done', elapsedMs: toNumberOrNull(done[1]) };
}

function readError(line: string): ProgressMessage | null {
  const error = ERROR_MARKER.exec(line);
  if (error?.[1] === undefined || error[2] === undefined) return null;
  return {
    kind: 'error',
    index: error[1] === '-' ? null : Number(error[1]),
    message: decodeMessage(error[2]),
  };
}

function readWarning(line: string): ProgressMessage | null {
  const warning = WARN_MARKER.exec(line);
  if (warning?.[1] === undefined) return null;
  return { kind: 'warning', message: decodeMessage(warning[1]) };
}

const READERS: readonly ((line: string) => ProgressMessage | null)[] = [
  readStep,
  readDone,
  readError,
  readWarning,
  decodeRunMarker,
];

/** Reads one stdout line of a generated script; anything else is a log. */
export function parseProgressLine(line: string): ProgressMessage {
  for (const read of READERS) {
    const message = read(line);
    if (message !== null) return message;
  }
  return { kind: 'log', text: line };
}
