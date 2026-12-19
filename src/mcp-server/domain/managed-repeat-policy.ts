import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';

export type ManagedRepeatProblem =
  'no-repeat' | 'unguarded-repeat' | 'continue-on-exhaustion';

/** Fail closed unless every managed loop has an explicit stop condition. */
export function managedRepeatProblem(
  events: readonly RecordingEvent[],
): ManagedRepeatProblem | null {
  const repeats = flattenSteps(events).filter(
    (event) => event.kind === 'repeat',
  );
  if (repeats.length === 0) return 'no-repeat';
  for (const repeat of repeats) {
    if (repeat.retryWhen === undefined) return 'unguarded-repeat';
    if (repeat.ifExhausted !== 'fail') return 'continue-on-exhaustion';
  }
  return null;
}
