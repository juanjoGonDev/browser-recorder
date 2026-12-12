import type { RecordingEvent } from './recording-event.ts';

/** What the script reported about a step beyond its status. */
export interface StepOutcome {
  readonly iteration?: number | null;
  readonly pick?: {
    readonly position: number;
    readonly scanned: number;
  } | null;
}

export type NotFoundReason = 'none-found' | 'exhausted';

/** `repeat 3/12` for a loop, `picked 2 of 31` for a pick; else nothing. */
export function stepNote(event: RecordingEvent, outcome: StepOutcome): string {
  if (event.kind === 'repeat' && outcome.iteration != null) {
    return `repeat ${String(outcome.iteration)}/${String(event.maxIterations)}`;
  }
  if (event.kind === 'pick-first' && outcome.pick != null) {
    return `picked ${String(outcome.pick.position)} of ${String(outcome.pick.scanned)}`;
  }
  return '';
}

/** The step's own words for a not-found outcome, for a screen or a line. */
export function describeNotFound(
  notFound: { readonly step: number; readonly reason: NotFoundReason },
  event: RecordingEvent | undefined,
): string {
  const step = `Step ${String(notFound.step + 1)}`;
  return `${step} (${event?.kind ?? 'step'}): ${notFoundMessage(notFound.reason, event)}`;
}

/** Why a step found nothing, in the words of the failure line. */
export function notFoundMessage(
  reason: NotFoundReason,
  event: RecordingEvent | undefined,
): string {
  if (reason === 'none-found') return 'none of the candidates matched';
  const times =
    event?.kind === 'repeat' ? `${String(event.maxIterations)} ` : '';
  return `repeated ${times}times and the condition never held`;
}
