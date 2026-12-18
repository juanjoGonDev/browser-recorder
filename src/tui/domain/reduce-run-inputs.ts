import { resolveDay } from '../../shared/domain/calendar-day.ts';
import {
  isSensitiveInput,
  type InputDeclaration,
} from '../../shared/domain/recording-inputs.ts';
import type { AppAction } from './app-action.ts';
import type { AppState, RunInputsScreen } from './app-state.ts';
import { defaultText, inputFacts } from './describe-input.ts';
import type { TextEdit } from './intent.ts';
import { updateScreen } from './screen-update.ts';
import {
  cycleChoice,
  focusOn,
  moveFocus,
  startForm,
  typeInto,
} from './values-form.ts';
import type { FieldSpec, RowsOf } from './values-form-types.ts';

const BOOLEANS = ['true', 'false'];

function kindOf(input: InputDeclaration): FieldSpec['kind'] {
  if (isSensitiveInput(input)) return 'secret';
  if (input.type === 'boolean') return 'choice';
  return input.type === 'string' && input.options !== undefined
    ? 'choice'
    : 'text';
}

function optionsOf(input: InputDeclaration): readonly string[] | undefined {
  if (input.type === 'boolean') return BOOLEANS;
  return input.type === 'string' ? input.options : undefined;
}

/** The resolved day goes beside a date default, so `+1` is never a guess. */
function factsOf(input: InputDeclaration, today: string): string {
  const resolved =
    input.type === 'date' && input.default !== undefined
      ? resolveDay(input.default, today)
      : null;
  return inputFacts(input)
    .map((fact) =>
      resolved !== null && fact.startsWith('default ')
        ? `${fact} (${resolved})`
        : fact,
    )
    .join(' · ');
}

/** One row per input, in declaration order. */
export function runInputRows(
  inputs: readonly InputDeclaration[],
  today: string,
): RowsOf {
  const rows = inputs.map((input): FieldSpec => {
    const options = optionsOf(input);
    return {
      id: input.name,
      label: input.name,
      kind: kindOf(input),
      ...(options === undefined ? {} : { options }),
      hint: [input.description, factsOf(input, today)]
        .filter((part) => part !== undefined && part !== '')
        .join(' · '),
    };
  });
  return () => rows;
}

/** What was typed for `slug` earlier in this session, if anything. */
export function sessionTexts(
  state: AppState,
  slug: string,
): Readonly<Record<string, string>> | undefined {
  return state.sessionInputs?.[slug];
}

function initialTexts(
  inputs: readonly InputDeclaration[],
  remembered: Readonly<Record<string, string>> | undefined,
): Record<string, string> {
  return Object.fromEntries(
    inputs.map((input) => [
      input.name,
      isSensitiveInput(input)
        ? ''
        : (remembered?.[input.name] ?? defaultText(input)),
    ]),
  );
}

type Opened = Extract<AppAction, { type: 'run-inputs-opened' }>;

export function runInputsOpened(state: AppState, action: Opened): AppState {
  const texts = initialTexts(action.inputs, sessionTexts(state, action.slug));
  const screen: RunInputsScreen = {
    kind: 'run-inputs',
    name: action.name,
    slug: action.slug,
    timing: action.timing,
    today: action.today,
    inputs: action.inputs,
    form: startForm(texts),
    error: null,
  };
  return { ...state, screen };
}

function onPrompt(
  state: AppState,
  update: (screen: RunInputsScreen) => RunInputsScreen,
): AppState {
  return updateScreen(state, 'run-inputs', update);
}

function rowsOfScreen(screen: RunInputsScreen): RowsOf {
  return runInputRows(screen.inputs, screen.today);
}

export function runInputsInvalid(
  state: AppState,
  name: string | null,
  message: string,
): AppState {
  return onPrompt(state, (screen) => ({
    ...screen,
    form:
      name === null
        ? screen.form
        : focusOn(screen.form, rowsOfScreen(screen), name),
    error: message,
  }));
}

/** Keeps the typed texts of every input that is not sensitive. */
export function rememberRunInputs(state: AppState): AppState {
  const { screen } = state;
  if (screen.kind !== 'run-inputs') return state;
  const kept = screen.inputs.filter((input) => !isSensitiveInput(input));
  const texts = Object.fromEntries(
    kept.map((input) => [input.name, screen.form.values[input.name] ?? '']),
  );
  const sessionInputs = { ...state.sessionInputs, [screen.slug]: texts };
  return { ...state, sessionInputs };
}

export function moveRunInputs(state: AppState, delta: number): AppState {
  return onPrompt(state, (screen) => ({
    ...screen,
    form: moveFocus(screen.form, rowsOfScreen(screen), delta),
  }));
}

export function cycleRunInputs(state: AppState, delta: number): AppState {
  return onPrompt(state, (screen) => ({
    ...screen,
    form: cycleChoice(screen.form, rowsOfScreen(screen), delta),
    error: null,
  }));
}

export function editRunInputs(state: AppState, edit: TextEdit): AppState {
  return onPrompt(state, (screen) => ({
    ...screen,
    form: typeInto(screen.form, rowsOfScreen(screen), edit),
    error: null,
  }));
}
