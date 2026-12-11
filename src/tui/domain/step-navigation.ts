import type { EditorChange } from './app-action.ts';
import type { EditorScreen } from './app-state.ts';
import type { EditableRecording } from './app-views.ts';
import type {
  RecordingEvent,
  RecordingEventKind,
} from '../../shared/domain/recording-event.ts';
import type { InputDeclaration } from '../../shared/domain/recording-inputs.ts';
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

const SAVED = 'Saved.';

const NO_INPUTS: readonly InputDeclaration[] = [];

/** The inputs a recording declares; one shared array stands for none. */
export function declaredInputs(
  recording: EditableRecording['recording'],
): readonly InputDeclaration[] {
  return recording.inputs ?? NO_INPUTS;
}

/** The steps and inputs of a recording as a draft of its own. */
export function draftOf({
  recording,
}: EditableRecording): EditorScreen['draft'] {
  return {
    events: recording.events,
    durationMs: recording.durationMs,
    inputs: declaredInputs(recording),
  };
}

type Outcome<K extends EditorChange['kind']> = (
  screen: EditorScreen,
  change: Extract<EditorChange, { kind: K }>,
) => EditorScreen;

/** Both files agree with the draft: it is the new base. */
export const savedScreen: Outcome<'saved'> = (screen, change) => ({
  ...screen,
  opened: change.opened,
  draft: draftOf(change.opened),
  error: null,
  notice: SAVED,
});

/**
 * `recording.json` holds a state the draft is not, so it becomes the base and
 * the draft stays unsaved: undo and Esc still ask, and Save retries.
 */
export const partlySavedScreen: Outcome<'partly-saved'> = (screen, change) => ({
  ...screen,
  opened: change.opened,
  error: change.message,
  notice: null,
});

export const failedScreen: Outcome<'failed'> = (screen, change) => ({
  ...screen,
  error: change.message,
  notice: null,
});
