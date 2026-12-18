import type { Predicate } from '../../shared/domain/condition.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';

import type { EditorChange } from './app-action.ts';

export const VIEW_ONLY_NOTICE =
  'Repeat and pick-first steps can be viewed but not edited yet.';

/** Whether a predicate looks at candidates, which the condition form cannot edit. */
function holdsSome(predicate: Predicate): boolean {
  if (predicate.kind === 'some') return true;
  if (predicate.kind === 'not') return holdsSome(predicate.predicate);
  if (predicate.kind === 'all' || predicate.kind === 'any') {
    return predicate.predicates.some(holdsSome);
  }
  return false;
}

function isViewOnlyStep(event: RecordingEvent): boolean {
  if (event.kind === 'repeat' || event.kind === 'pick-first') return true;
  return event.kind === 'if' && holdsSome(event.condition.predicate);
}

/**
 * Whether the editor can only show these steps: its tree edits know `if`
 * alone, so a recording with a repeat, a pick-first or a candidate condition
 * is viewed, never changed, until the editor learns them.
 */
export function isViewOnly(events: readonly RecordingEvent[]): boolean {
  return flattenSteps(events).some(isViewOnlyStep);
}

/** What a view-only editor still does: leave, answer and report. */
const VIEW_ONLY_CHANGES: ReadonlySet<EditorChange['kind']> = new Set([
  'request-discard',
  'close-mode',
  'saved',
  'partly-saved',
  'failed',
  'notice',
]);

/** Whether the recording is view-only and `kind` would change it. */
export function refusesChange(
  events: readonly RecordingEvent[],
  kind: EditorChange['kind'],
): boolean {
  return !VIEW_ONLY_CHANGES.has(kind) && isViewOnly(events);
}
