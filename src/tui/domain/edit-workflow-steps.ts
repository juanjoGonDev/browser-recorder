import {
  DEFAULT_MAX_CANDIDATES,
  DEFAULT_MAX_ITERATIONS,
  DEFAULT_WINDOW_MS,
  MAX_BRANCH_DEPTH,
  type CandidateCheck,
  type Condition,
} from '../../shared/domain/condition.ts';
import type { Target } from '../../shared/domain/locator.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { canRepeat } from '../../shared/domain/step-kinds.ts';
import {
  replaceStep,
  stepAt,
  wrapBlock,
  type StepDraft,
  type TreeEdit,
} from './edit-steps.ts';
import { fitsAt, locate, type Events } from './step-tree.ts';

type PickFirst = Extract<RecordingEvent, { kind: 'pick-first' }>;
type Slot = Extract<RecordingEvent, { kind: 'click' | 'fill' }>;

/** What the key was refused for, or the edit it makes. */
export type WorkflowEdit =
  | { readonly isValid: true; readonly edit: TreeEdit }
  | { readonly isValid: false; readonly message: string };

const PICK_FORMATS = ['iso', 'dd/MM/yyyy', 'd MMMM yyyy'] as const;
const NOT_PICKABLE = 'Only a click or a fill can pick the first match.';
const SECRET_FILL =
  'A password fill cannot pick the first match; its value would be lost.';
const NO_NEXT_TARGET =
  'A repeat waits for a later step to show; there is none after this one.';
const NOTHING_TO_WRAP = 'Select a step to repeat.';

function refused(message: string): WorkflowEdit {
  return { isValid: false, message };
}

function accepted(edit: TreeEdit): WorkflowEdit {
  return { isValid: true, edit };
}

/** Date on or after the first date input, or else just enabled. */
function defaultCheck(draft: StepDraft): CandidateCheck {
  const date = draft.inputs.find((input) => input.type === 'date');
  if (date === undefined) return { kind: 'element', state: 'enabled' };
  return {
    kind: 'date',
    source: { kind: 'text' },
    formats: [...PICK_FORMATS],
    range: { kind: 'on-or-after', date: { kind: 'input', name: date.name } },
  };
}

function pickOf(event: Slot, where: CandidateCheck): PickFirst {
  const { offsetMs, pageId } = event;
  const action =
    event.kind === 'fill'
      ? ({ kind: 'fill', value: event.value } as const)
      : ({ kind: 'click' } as const);
  return {
    kind: 'pick-first',
    offsetMs,
    pageId,
    target: { ...event.target, nth: null },
    where,
    action,
    windowMs: DEFAULT_WINDOW_MS,
    maxCandidates: DEFAULT_MAX_CANDIDATES,
    ifNone: 'fail',
  };
}

/** A click or fill becomes a pick-first on every match of its target. */
export function convertToPick(draft: StepDraft, index: number): WorkflowEdit {
  const event = stepAt(draft.events, index);
  if (event?.kind !== 'click' && event?.kind !== 'fill') {
    return refused(NOT_PICKABLE);
  }
  if (event.kind === 'fill' && event.isSensitive) return refused(SECRET_FILL);
  const pick = pickOf(event, defaultCheck(draft));
  const next = replaceStep(draft, index, pick);
  return accepted({ draft: next, selected: index });
}

function targetOf(step: RecordingEvent): Target | null {
  return 'target' in step ? step.target : null;
}

/** The target of the first step after the wrapped ones that has one. */
function nextTarget(events: Events, from: number): Target | null {
  for (const step of flattenSteps(events).slice(from)) {
    const target = targetOf(step);
    if (target !== null) return target;
  }
  return null;
}

function untilVisible(target: Target): Condition {
  return {
    predicate: { kind: 'element', target, state: 'visible' },
    windowMs: DEFAULT_WINDOW_MS,
  };
}

/** Wraps the step and its follow-ups in a repeat that waits for the next one. */
export function wrapInRepeat(draft: StepDraft, index: number): WorkflowEdit {
  const wrapped = wrapBlock(draft, index, (steps, { offsetMs, pageId }) => {
    const bad = flattenSteps(steps).find((step) => !canRepeat(step.kind));
    if (bad !== undefined) return `A ${bad.kind} cannot go inside a repeat.`;
    const target = nextTarget(draft.events, index + flattenSteps(steps).length);
    if (target === null) return NO_NEXT_TARGET;
    return {
      kind: 'repeat',
      offsetMs,
      pageId,
      until: untilVisible(target),
      maxIterations: DEFAULT_MAX_ITERATIONS,
      ifExhausted: 'fail',
      body: steps,
    };
  });
  if (typeof wrapped === 'string') return refused(wrapped);
  if (wrapped === null) return refused(wrapReason(draft, index));
  return accepted(wrapped);
}

function wrapReason(draft: StepDraft, index: number): string {
  return locate(draft.events, index) === null
    ? NOTHING_TO_WRAP
    : `Nesting is limited to ${String(MAX_BRANCH_DEPTH)} levels.`;
}

/** Why a step cannot move one slot into the body next to it, if it cannot. */
export function bodyRefusal(
  draft: StepDraft,
  index: number,
  delta: -1 | 1,
): string | null {
  const place = locate(draft.events, index);
  if (place === null) return null;
  const neighbour = place.siblings[place.position + delta];
  if (neighbour?.kind !== 'repeat') return null;
  if (!canRepeat(place.event.kind)) {
    return `A ${place.event.kind} cannot go inside a repeat.`;
  }
  return fitsAt(place.level + 1, [place.event])
    ? null
    : `Nesting is limited to ${String(MAX_BRANCH_DEPTH)} levels.`;
}
