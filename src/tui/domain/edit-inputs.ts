import { inputNamesUsed } from '../../shared/domain/input-uses.ts';
import { flattenSteps } from '../../shared/domain/recording-event.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';
import type { InputDeclaration } from '../../shared/domain/recording-inputs.ts';
import type { StepDraft } from './edit-steps.ts';
import type { Checked } from './editor-input.ts';

type Events = readonly RecordingEvent[];

/** The run-order numbers, counted from one, of the steps that use an input. */
export function stepsUsing(events: Events, name: string): readonly number[] {
  return flattenSteps(events).flatMap((step, at) =>
    inputNamesUsed(step).includes(name) ? [at + 1] : [],
  );
}

function listed(numbers: readonly number[]): string {
  const words = numbers.map(String);
  const last = words.at(-1) ?? '';
  const noun = words.length === 1 ? 'step' : 'steps';
  if (words.length === 1) return `${noun} ${last}`;
  return `${noun} ${words.slice(0, -1).join(', ')} and ${last}`;
}

function refuse(message: string): Checked<StepDraft> {
  return { isValid: false, message };
}

function withInputs(
  draft: StepDraft,
  inputs: readonly InputDeclaration[],
): Checked<StepDraft> {
  return { isValid: true, value: { ...draft, inputs } };
}

function isTaken(draft: StepDraft, input: InputDeclaration, at: number) {
  return draft.inputs.some(
    (each, index) => index !== at && each.name === input.name,
  );
}

const TAKEN = (name: string): string =>
  `There is already an input named ${name}.`;

export function addInput(
  draft: StepDraft,
  input: InputDeclaration,
): Checked<StepDraft> {
  if (isTaken(draft, input, -1)) return refuse(TAKEN(input.name));
  return withInputs(draft, [...draft.inputs, input]);
}

/** Keeps the position; a used input keeps its name so no step loses it. */
export function replaceInput(
  draft: StepDraft,
  index: number,
  input: InputDeclaration,
): Checked<StepDraft> {
  const old = draft.inputs[index];
  if (old === undefined) return addInput(draft, input);
  if (isTaken(draft, input, index)) return refuse(TAKEN(input.name));
  const users =
    old.name === input.name ? [] : stepsUsing(draft.events, old.name);
  if (users.length > 0) {
    return refuse(
      `Input ${old.name} is used by ${listed(users)}, so it keeps its name.`,
    );
  }
  return withInputs(
    draft,
    draft.inputs.map((each, at) => (at === index ? input : each)),
  );
}

export function deleteInput(
  draft: StepDraft,
  index: number,
): Checked<StepDraft> {
  const old = draft.inputs[index];
  if (old === undefined) return { isValid: true, value: draft };
  const users = stepsUsing(draft.events, old.name);
  if (users.length > 0) {
    return refuse(`Input ${old.name} is used by ${listed(users)}.`);
  }
  return withInputs(
    draft,
    draft.inputs.filter((_, at) => at !== index),
  );
}

/** The names a condition can test: the boolean inputs of the draft. */
export function booleanNames(draft: StepDraft): readonly string[] {
  return draft.inputs.flatMap((input) =>
    input.type === 'boolean' ? [input.name] : [],
  );
}
