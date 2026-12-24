import type { DialogType } from '../../shared/domain/recording-event.ts';
import { decodeRunMarker, type RunMarker } from './run-markers.ts';

export type NotFoundReason = 'none-found' | 'exhausted';

export type ProgressMessage =
  | RunMarker
  | {
      readonly kind: 'step';
      readonly index: number;
      readonly elapsedMs: number | null;
    }
  | { readonly kind: 'done'; readonly elapsedMs: number | null }
  | { readonly kind: 'pause'; readonly step: number }
  | { readonly kind: 'resume'; readonly step: number }
  /** The steps of a branch a condition did not take, by run order. */
  | { readonly kind: 'skip'; readonly first: number; readonly last: number }
  /** Iteration `iteration` of the repeat `step` starts; its body is `first`..`last`. */
  | {
      readonly kind: 'iteration';
      readonly step: number;
      readonly iteration: number;
      readonly first: number;
      readonly last: number;
    }
  /** The candidate a pick-first chose, counted from one, and how many were read. */
  | {
      readonly kind: 'pick';
      readonly step: number;
      readonly position: number;
      readonly scanned: number;
    }
  /** The step found nothing: a pick matched no candidate or a loop was exhausted. */
  | {
      readonly kind: 'none';
      readonly step: number;
      readonly reason: NotFoundReason;
    }
  | {
      readonly kind: 'error';
      readonly index: number | null;
      readonly message: string;
    }
  | { readonly kind: 'warning'; readonly message: string }
  | {
      readonly kind: 'dialog';
      readonly id: number;
      readonly dialogType: DialogType;
      readonly message: string;
      readonly defaultValue: string;
    }
  /** What the page looked like where an inspection stopped, as JSON text. */
  | { readonly kind: 'inspection'; readonly json: string }
  | { readonly kind: 'log'; readonly text: string };

const STEP_MARKER = /^::step (\d+)(?: (\d+))?$/;
const DONE_MARKER = /^::done(?: (\d+))?$/;
const PAUSE_MARKER = /^::pause (\d+)$/;
const RESUME_MARKER = /^::resume (\d+)$/;
const ERROR_MARKER = /^::error (\d+|-) (.*)$/;
const WARN_MARKER = /^::warn (.*)$/;
const SKIP_MARKER = /^::skip (\d+) (\d+)$/;
const ITER_MARKER = /^::iter (\d+) (\d+) (\d+) (\d+)$/;
const PICK_MARKER = /^::pick (\d+) (\d+) (\d+)$/;
const INSPECT_MARKER = /^::inspect (.+)$/;
const DIALOG_MARKER = /^::dialog (\d+) (.+)$/;
const DIALOG_TYPES: readonly unknown[] = [
  'alert',
  'confirm',
  'prompt',
  'beforeunload',
];
const NONE_MARKER = /^::none (\d+) (none-found|exhausted)$/;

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

function readControl(
  line: string,
  marker: RegExp,
  kind: 'pause' | 'resume',
): ProgressMessage | null {
  const match = marker.exec(line);
  return match?.[1] === undefined ? null : { kind, step: Number(match[1]) };
}

function readPause(line: string): ProgressMessage | null {
  return readControl(line, PAUSE_MARKER, 'pause');
}

function readResume(line: string): ProgressMessage | null {
  return readControl(line, RESUME_MARKER, 'resume');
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

function readSkip(line: string): ProgressMessage | null {
  const skip = SKIP_MARKER.exec(line);
  if (skip?.[1] === undefined || skip[2] === undefined) return null;
  return { kind: 'skip', first: Number(skip[1]), last: Number(skip[2]) };
}

function readIteration(line: string): ProgressMessage | null {
  const match = ITER_MARKER.exec(line);
  if (match === null) return null;
  const [step, iteration, first, last] = match.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
  ];
  return { kind: 'iteration', step, iteration, first, last };
}

function readPick(line: string): ProgressMessage | null {
  const match = PICK_MARKER.exec(line);
  if (match === null) return null;
  const [step, position, scanned] = match.slice(1).map(Number) as [
    number,
    number,
    number,
  ];
  return { kind: 'pick', step, position, scanned };
}

function readNone(line: string): ProgressMessage | null {
  const match = NONE_MARKER.exec(line);
  if (match?.[1] === undefined) return null;
  return {
    kind: 'none',
    step: Number(match[1]),
    reason: match[2] as NotFoundReason,
  };
}

function readInspection(line: string): ProgressMessage | null {
  const match = INSPECT_MARKER.exec(line);
  return match?.[1] === undefined
    ? null
    : { kind: 'inspection', json: match[1] };
}

function readDialog(line: string): ProgressMessage | null {
  const match = DIALOG_MARKER.exec(line);
  if (match?.[1] === undefined || match[2] === undefined) return null;
  let ask: Record<string, unknown>;
  try {
    ask = JSON.parse(match[2]) as Record<string, unknown>;
  } catch {
    return null;
  }
  const { dialogType, message, defaultValue } = ask;
  const isAsk =
    DIALOG_TYPES.includes(dialogType) &&
    typeof message === 'string' &&
    typeof defaultValue === 'string';
  if (!isAsk) return null;
  return {
    kind: 'dialog',
    id: Number(match[1]),
    dialogType: dialogType as DialogType,
    message,
    defaultValue,
  };
}

/** A result line the decoder refused: worth a note, never its text. */
function readDroppedResult(line: string): ProgressMessage | null {
  return line.startsWith('::result ')
    ? { kind: 'warning', message: 'A result marker was dropped.' }
    : null;
}

const READERS: readonly ((line: string) => ProgressMessage | null)[] = [
  readStep,
  readSkip,
  readIteration,
  readPick,
  readNone,
  readDone,
  readPause,
  readResume,
  readError,
  readWarning,
  readInspection,
  readDialog,
  decodeRunMarker,
  readDroppedResult,
];

/** Reads one stdout line of a generated script; anything else is a log. */
export function parseProgressLine(line: string): ProgressMessage {
  for (const read of READERS) {
    const message = read(line);
    if (message !== null) return message;
  }
  return { kind: 'log', text: line };
}
