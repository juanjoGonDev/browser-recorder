import type { RecordingEvent } from '../../shared/domain/recording-event.ts';

export type StepBranch = 'then' | 'else' | 'body';

/** Where one step sits: its run-order number and the step that holds it. */
export interface StepPlace {
  readonly index: number;
  readonly depth: number;
  readonly parent: number | null;
  readonly branch: StepBranch | null;
}

/**
 * The place of every step in run order, the order `flattenSteps` gives: an
 * `if`, then its `then` steps, then its `else` steps; a `repeat`, then its
 * body. Numbers count from zero, as in the script and the run log.
 */
export function outlineSteps(
  events: readonly RecordingEvent[],
): readonly StepPlace[] {
  const places: StepPlace[] = [];
  const walk = (
    list: readonly RecordingEvent[],
    holder: Pick<StepPlace, 'depth' | 'parent' | 'branch'>,
  ): void => {
    for (const event of list) {
      const index = places.length;
      places.push({ index, ...holder });
      const inside = { depth: holder.depth + 1, parent: index };
      if (event.kind === 'if') {
        walk(event.then, { ...inside, branch: 'then' });
        walk(event.else, { ...inside, branch: 'else' });
      } else if (event.kind === 'repeat') {
        walk(event.body, { ...inside, branch: 'body' });
      }
    }
  };
  walk(events, { depth: 0, parent: null, branch: null });
  return places;
}
