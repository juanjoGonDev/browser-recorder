import {
  blockEndMs,
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { StepDraft, TreeEdit } from './edit-steps.ts';
import { climb, locate, splice, type Events } from './step-tree.ts';

export interface StepPlacement {
  readonly events: Events;
  readonly selected: number;
}

export function placeEvent(
  events: Events,
  index: number,
  event: unknown,
): StepPlacement | null {
  if (events.length === 0) {
    return index === 0
      ? { events: [event as RecordingEvent], selected: 0 }
      : null;
  }
  const place = locate(events, index);
  if (place === null) return null;
  const siblings = splice(
    place.siblings,
    [place.position + 1, 0],
    [event as RecordingEvent],
  );
  return {
    events: climb(place, siblings, false),
    selected: index + flattenSteps([place.event]).length,
  };
}

export function insertStep(
  draft: StepDraft,
  index: number,
  event: RecordingEvent,
): TreeEdit | null {
  const placement = placeEvent(draft.events, index, event);
  if (placement === null) return null;
  return {
    draft: {
      ...draft,
      events: placement.events,
      durationMs: Math.max(draft.durationMs, blockEndMs(event)),
    },
    selected: placement.selected,
  };
}
