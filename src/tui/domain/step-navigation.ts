import type {
  RecordingEvent,
  RecordingEventKind,
} from '../../shared/domain/recording-event.ts';
import { armsNavigation } from '../../shared/domain/step-kinds.ts';
import {
  hasOpener,
  stepsOnPath,
  type PathStep,
} from '../../shared/domain/page-order.ts';

/** What a step does to the page it runs on, as the replay will do it. */
export type NavigationEffect =
  | { readonly kind: 'none' }
  | { readonly kind: 'loads' }
  | { readonly kind: 'reloads' }
  | { readonly kind: 'back' }
  | { readonly kind: 'forward' }
  /** `hasOpener` is false for a popup no earlier action can open. */
  | { readonly kind: 'opens-tab'; readonly hasOpener: boolean }
  | { readonly kind: 'closes-tab' }
  /** An action whose navigation the step at `waitIndex` waits for. */
  | { readonly kind: 'navigates'; readonly waitIndex: number }
  /** `null` when no earlier step on the tab can cause the navigation. */
  | { readonly kind: 'waits'; readonly triggerIndex: number | null };

const NONE: NavigationEffect = { kind: 'none' };

const OWN_EFFECTS: Partial<Record<RecordingEventKind, NavigationEffect>> = {
  goto: { kind: 'loads' },
  reload: { kind: 'reloads' },
  'go-back': { kind: 'back' },
  'go-forward': { kind: 'forward' },
  'page-closed': { kind: 'closes-tab' },
};

function ownEffect(step: PathStep): NavigationEffect {
  const { event, before } = step;
  if (event.kind !== 'page-opened') return OWN_EFFECTS[event.kind] ?? NONE;
  return {
    kind: 'opens-tab',
    hasOpener: hasOpener([...before, event], before.length),
  };
}

/** The latest step before `step` on its path that arms its tab's navigation. */
function triggerOf(
  step: PathStep,
  indexes: ReadonlyMap<RecordingEvent, number>,
): number | null {
  const trigger = step.before
    .filter(
      (earlier) =>
        armsNavigation(earlier) && earlier.pageId === step.event.pageId,
    )
    .at(-1);
  return trigger === undefined ? null : (indexes.get(trigger) ?? null);
}

/**
 * The effect of every step in run order. A `wait-for-url` waits for the
 * navigation of the latest step on its own path and tab that arms one,
 * exactly as the generated script arms it; a step of the other branch of an
 * `if` never does. That step is shown as the one that navigates unless it is
 * a navigation of its own, such as a `goto` that redirects.
 */
export function navigationEffects(
  events: readonly RecordingEvent[],
): readonly NavigationEffect[] {
  const paths = stepsOnPath(events);
  const indexes = new Map(paths.map(({ event, index }) => [event, index]));
  const effects = paths.map(ownEffect);
  for (const step of paths) {
    if (step.event.kind !== 'wait-for-url') continue;
    const triggerIndex = triggerOf(step, indexes);
    effects[step.index] = { kind: 'waits', triggerIndex };
    if (triggerIndex !== null && effects[triggerIndex] === NONE) {
      effects[triggerIndex] = { kind: 'navigates', waitIndex: step.index };
    }
  }
  return effects;
}
