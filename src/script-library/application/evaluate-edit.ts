import type { Recording } from '../../shared/domain/recording.ts';
import { flattenSteps } from '../../shared/domain/recording-event.ts';
import { RecordingFormatError } from '../../shared/domain/recording-format-error.ts';
import {
  parseEventsStrict,
  type StrictProblem,
} from '../domain/parse-events-strict.ts';
import { parseRecording } from '../domain/parse-recording.ts';
import { diffSteps, type StepDiff } from '../domain/step-diff.ts';

/** What a client proposed, once the caller resolved what it stands for. */
export type Prepared =
  | {
      readonly kind: 'ready';
      readonly events: unknown;
      readonly inputs: unknown;
      /** Put back as it was; omitted, the duration only grows. */
      readonly durationMs?: number;
      readonly warnings: readonly string[];
    }
  | {
      readonly kind: 'invalid';
      readonly problems: readonly StrictProblem[];
      readonly warnings: readonly string[];
    };

export type Evaluated =
  | {
      readonly kind: 'invalid';
      readonly problems: readonly StrictProblem[];
      readonly warnings: readonly string[];
    }
  | {
      readonly kind: 'valid';
      readonly candidate: Recording;
      readonly warnings: readonly string[];
      readonly diff: StepDiff;
    };

function problemOf(error: unknown): StrictProblem {
  if (error instanceof RecordingFormatError) {
    const prefix = `Invalid recording: ${error.field} `;
    const message = error.message.startsWith(prefix)
      ? error.message.slice(prefix.length)
      : error.message;
    return { path: error.field, message };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { path: 'events', message };
}

/**
 * Whether `prepared` is a recording the library accepts: the strict check,
 * then the loader's own parser and the script renderer, which the TUI
 * editor's save runs as well. `valid` means it loads and renders.
 */
export function evaluateEdit(
  rules: { readonly renderScript: (recording: Recording) => string },
  current: Recording,
  prepared: Prepared,
): Evaluated {
  const { warnings } = prepared;
  if (prepared.kind === 'invalid') {
    return { kind: 'invalid', problems: prepared.problems, warnings };
  }
  const strict = parseEventsStrict(prepared.events);
  if (strict.length > 0) return { kind: 'invalid', problems: strict, warnings };
  const events = prepared.events as Recording['events'];
  const latest = Math.max(0, ...flattenSteps(events).map((s) => s.offsetMs));
  try {
    const candidate = parseRecording({
      ...current,
      events,
      inputs: prepared.inputs,
      durationMs: Math.max(prepared.durationMs ?? current.durationMs, latest),
    });
    rules.renderScript(candidate);
    const diff = diffSteps(current.events, candidate.events);
    return { kind: 'valid', candidate, warnings, diff };
  } catch (error) {
    return { kind: 'invalid', problems: [problemOf(error)], warnings };
  }
}
