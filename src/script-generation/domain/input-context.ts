import type { Target } from '../../shared/domain/locator.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import { isFollowUp, isPassive } from '../../shared/domain/step-kinds.ts';

const FOCUS_KEYS: ReadonlySet<string> = new Set(['Tab', 'Shift+Tab']);

function isSameTarget(a: Target, b: Target): boolean {
  return (
    JSON.stringify([a.locator, a.nth, a.framePath]) ===
    JSON.stringify([b.locator, b.nth, b.framePath])
  );
}

/** The last step before `index` that did something: follow-ups and passive steps only observe. */
function previousAction(
  events: readonly RecordingEvent[],
  index: number,
): RecordingEvent | null {
  for (let at = index - 1; at >= 0; at -= 1) {
    const event = events[at];
    if (event !== undefined && !isFollowUp(event) && !isPassive(event)) {
      return event;
    }
  }
  return null;
}

function leavesFocusOn(
  previous: RecordingEvent,
  fill: RecordingEvent,
): boolean {
  if (previous.kind === 'press') return FOCUS_KEYS.has(previous.key);
  if (fill.kind !== 'fill') return false;
  const isClick = previous.kind === 'click' || previous.kind === 'dblclick';
  return (
    isClick &&
    previous.pageId === fill.pageId &&
    isSameTarget(previous.target, fill.target)
  );
}

/**
 * Whether the field of the fill at `index` already has focus: the person
 * clicked it, or tabbed into it, in the step right before. Decided from the
 * recording so the generated script stays the same for the same recording.
 */
export function isFieldFocused(
  events: readonly RecordingEvent[],
  index: number,
): boolean {
  const fill = events[index];
  const previous = previousAction(events, index);
  if (fill === undefined || previous === null) return false;
  return leavesFocusOn(previous, fill);
}

/** The offset of the step after `index`, which bounds a held drag; null for the last. */
export function nextOffsetMs(
  events: readonly RecordingEvent[],
  index: number,
): number | null {
  return events[index + 1]?.offsetMs ?? null;
}
