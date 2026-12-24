import { resultFormOf } from './result-form-values.ts';
import {
  DEFAULT_WINDOW_MS,
  type Condition,
  type Predicate,
} from '../../shared/domain/condition.ts';
import type { Target } from '../../shared/domain/locator.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import type { EditorField, EditorScreen } from './app-state.ts';
import {
  conditionForm,
  isSameTarget,
  type ConditionForm,
  type RepeatHeader,
} from './condition-form.ts';
import { booleanNames } from './edit-inputs.ts';
import {
  pauseBefore,
  replaceStep,
  setFillText,
  setPause,
  setStepUrl,
  stepAt,
  type StepDraft,
} from './edit-steps.ts';
import {
  buildCondition,
  checkFillText,
  checkStepUrl,
  formatSeconds,
  parseIterations,
  parsePause,
  type Checked,
} from './editor-input.ts';
import {
  appliedValues,
  isValuesMode,
  openPick,
} from './reduce-editor-forms.ts';
import { emptyField } from './text-input.ts';

type IfStep = Extract<RecordingEvent, { kind: 'if' }>;
type RepeatStep = Extract<RecordingEvent, { kind: 'repeat' }>;
type ConditionHost = IfStep | RepeatStep;

const NESTED_CONDITION =
  'This condition nests groups deeper than the form edits or uses an input; change it in the file.';
const ANY_URL: Predicate = {
  kind: 'url',
  operator: 'contains',
  value: { kind: 'literal', text: '/' },
  isCaseSensitive: true,
};

/** What `e` edits on a step: its typed text or its URL, when it has one. */
function valueField(
  event: RecordingEvent,
): { readonly field: EditorField; readonly value: string } | null {
  if (event.kind === 'wait-for-url') return { field: 'url', value: event.url };
  if (event.kind === 'goto') {
    return typeof event.url === 'string'
      ? { field: 'url', value: event.url }
      : null;
  }
  if (event.kind !== 'fill' || typeof event.value !== 'string') return null;
  // A password is never shown, not even to be edited: it is typed anew.
  return { field: 'text', value: event.isSensitive ? '' : event.value };
}

function targetsIn(predicate: Predicate): readonly Target[] {
  if ('target' in predicate) return [predicate.target];
  if (predicate.kind === 'not') return targetsIn(predicate.predicate);
  return 'predicates' in predicate
    ? predicate.predicates.flatMap(targetsIn)
    : [];
}

function unique(targets: readonly Target[]): readonly Target[] {
  return targets.filter(
    (target, at) =>
      targets.findIndex((each) => isSameTarget(each, target)) === at,
  );
}

/** The targets of the steps on a tab, the first step's own first. */
function pageTargets(
  pageId: string,
  steps: readonly RecordingEvent[],
): readonly Target[] {
  return steps.flatMap((step) =>
    step.pageId === pageId && 'target' in step && step.target !== null
      ? [step.target]
      : [],
  );
}

/** What the condition of `host` can look at: its own targets, then its tab's. */
function conditionOf(host: ConditionHost): Condition {
  return host.kind === 'if' ? host.condition : host.until;
}

function conditionTargets(host: ConditionHost, events: StepDraft['events']) {
  const own = targetsIn(conditionOf(host).predicate);
  return unique([...own, ...pageTargets(host.pageId, flattenSteps(events))]);
}

/** A new `if` waits for the wrapped step's target, or any page, to show. */
export function defaultCondition(
  event: RecordingEvent,
  events: StepDraft['events'],
): Condition {
  const steps = [event, ...flattenSteps(events)];
  const [target] = pageTargets(event.pageId, steps);
  const predicate: Predicate =
    target === undefined
      ? ANY_URL
      : { kind: 'element', target, state: 'visible' };
  return { predicate, windowMs: DEFAULT_WINDOW_MS };
}

function repeatHeader(host: ConditionHost): RepeatHeader | undefined {
  return host.kind === 'repeat'
    ? {
        iterations: String(host.maxIterations),
        exhausted: host.ifExhausted,
      }
    : undefined;
}

function openCondition(
  screen: EditorScreen,
  host: ConditionHost,
): EditorScreen {
  const targets = conditionTargets(host, screen.draft.events);
  const inputs = booleanNames(screen.draft);
  const repeat = repeatHeader(host);
  const form = conditionForm(conditionOf(host), {
    targets,
    inputs,
    ...(repeat === undefined ? {} : { repeat }),
  });
  if (form === null)
    return { ...screen, error: NESTED_CONDITION, notice: null };
  return {
    ...screen,
    mode: { kind: 'condition', form },
    error: null,
    notice: null,
  };
}

// ponytail: JSON equality; a parser key order unlike the builder costs one extra undo step
function isSameCondition(first: Condition, second: Condition): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}

const PAUSE_HINT = 'press p to change its pause.';

// A value bound to an input or a template is not text to retype: flattening
// it here would drop the binding.
function noValueMessage(event: RecordingEvent): string {
  const bound =
    event.kind === 'fill'
      ? event.value
      : event.kind === 'goto'
        ? event.url
        : '';
  if (typeof bound === 'string') {
    return `A ${event.kind} has no text or URL to edit; ${PAUSE_HINT}`;
  }
  const what = event.kind === 'fill' ? 'text' : 'URL';
  const source = bound.kind === 'input' ? 'an input' : 'a template';
  return `This ${what} comes from ${source}; ${PAUSE_HINT}`;
}

function opened(
  screen: EditorScreen,
  field: EditorField,
  value: string,
): EditorScreen {
  return {
    ...screen,
    mode: { kind: 'edit', field, input: emptyField(value) },
    error: null,
    notice: null,
  };
}

/** The form a step's value opens, or `null` when it is a plain field. */
function openForm(
  screen: EditorScreen,
  event: RecordingEvent,
): EditorScreen | null {
  if (event.kind === 'if' || event.kind === 'repeat') {
    return openCondition(screen, event);
  }
  if (event.kind === 'pick-first') return openPick(screen, event);
  if (event.kind !== 'assert' && event.kind !== 'extract') return null;
  const form = resultFormOf(event);
  const mode = { kind: 'result-form', form, isNew: false } as const;
  return { ...screen, mode, error: null, notice: null };
}

/** Opens the field `target` names on the selected step, prefilled. */
export function beginEdit(
  screen: EditorScreen,
  target: 'value' | 'pause',
): EditorScreen {
  const index = screen.cursor.selected;
  const event = stepAt(screen.draft.events, index);
  if (screen.mode.kind !== 'browse' || event === undefined) return screen;
  const form = target === 'value' ? openForm(screen, event) : null;
  if (form !== null) return form;
  if (target === 'pause') {
    const pause = pauseBefore(screen.draft.events, index);
    return opened(screen, 'pause', formatSeconds(pause));
  }
  const value = valueField(event);
  if (value === null) {
    return { ...screen, error: noValueMessage(event), notice: null };
  }
  return opened(screen, value.field, value.value);
}

function mapChecked<T>(
  checked: Checked<T>,
  apply: (value: T) => StepDraft,
): Checked<StepDraft> {
  return checked.isValid
    ? { isValid: true, value: apply(checked.value) }
    : checked;
}

/** True when the selected step is a fill whose value is a secret. */
export function isSensitiveAt(draft: StepDraft, index: number): boolean {
  const event = stepAt(draft.events, index);
  return event?.kind === 'fill' && event.isSensitive;
}

interface Applying {
  readonly draft: StepDraft;
  readonly index: number;
  readonly form: ConditionForm;
}

function appliedIf(at: Applying, host: IfStep): Checked<StepDraft> {
  const { draft, index, form } = at;
  return mapChecked(buildCondition(form), (condition) =>
    isSameCondition(condition, host.condition)
      ? draft
      : replaceStep(draft, index, { ...host, condition }),
  );
}

function appliedRepeat(at: Applying, host: RepeatStep): Checked<StepDraft> {
  const { draft, index, form } = at;
  const until = buildCondition(form);
  const iterations = parseIterations(form.repeat?.iterations ?? '');
  if (!until.isValid) return until;
  if (!iterations.isValid) return iterations;
  const changed: RepeatStep = {
    ...host,
    until: until.value,
    maxIterations: iterations.value,
    ifExhausted: form.repeat?.exhausted ?? host.ifExhausted,
  };
  const isSame = JSON.stringify(changed) === JSON.stringify(host);
  const value = isSame ? draft : replaceStep(draft, index, changed);
  return { isValid: true, value };
}

function appliedCondition(
  screen: EditorScreen,
  form: ConditionForm,
): Checked<StepDraft> | null {
  const { draft } = screen;
  const index = screen.cursor.selected;
  const host = stepAt(draft.events, index);
  const at = { draft, index, form };
  if (host?.kind === 'if') return appliedIf(at, host);
  return host?.kind === 'repeat' ? appliedRepeat(at, host) : null;
}

/**
 * The draft with the open field applied, the reason it is refused, or `null`
 * when no field is open. The same draft comes back for an unchanged value.
 */
export function editedDraft(screen: EditorScreen): Checked<StepDraft> | null {
  const { mode, draft } = screen;
  const index = screen.cursor.selected;
  if (mode.kind === 'condition') return appliedCondition(screen, mode.form);
  if (isValuesMode(mode)) {
    return appliedValues(screen);
  }
  if (mode.kind !== 'edit') return null;
  const text = mode.input.value;
  switch (mode.field) {
    case 'pause':
      return mapChecked(parsePause(text), (ms) => setPause(draft, index, ms));
    case 'url':
      return mapChecked(checkStepUrl(text), (url) =>
        setStepUrl(draft, index, url),
      );
    case 'text':
      return mapChecked(
        checkFillText(text, isSensitiveAt(draft, index)),
        (value) => setFillText(draft, index, value),
      );
  }
}
