import type {
  PageId,
  RecordingEvent,
  RecordingEventKind,
} from '../../shared/domain/recording-event.ts';
import { armsNavigation } from '../../shared/domain/step-kinds.ts';
import { hasOpener } from './page-order.ts';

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

/**
 * The effect of every step. A `wait-for-url` waits for the navigation of the
 * latest step on its tab that arms one, exactly as the generated script arms
 * it; that step is shown as the one that navigates unless it is a navigation
 * of its own, such as a `goto` that redirects.
 */
export function navigationEffects(
  events: readonly RecordingEvent[],
): readonly NavigationEffect[] {
  const effects = events.map((event, index): NavigationEffect =>
    event.kind === 'page-opened'
      ? { kind: 'opens-tab', hasOpener: hasOpener(events, index) }
      : (OWN_EFFECTS[event.kind] ?? NONE),
  );
  const lastArming = new Map<PageId, number>();
  events.forEach((event, index) => {
    if (event.kind !== 'wait-for-url') {
      if (armsNavigation(event)) lastArming.set(event.pageId, index);
      return;
    }
    const triggerIndex = lastArming.get(event.pageId) ?? null;
    effects[index] = { kind: 'waits', triggerIndex };
    if (triggerIndex !== null && effects[triggerIndex] === NONE) {
      effects[triggerIndex] = { kind: 'navigates', waitIndex: index };
    }
  });
  return effects;
}
