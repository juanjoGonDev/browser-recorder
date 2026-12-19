import type { Recording } from '../../shared/domain/recording.ts';
import {
  maskedFields,
  stepOrigins,
  type MaskedField,
} from './masked-fields.ts';
import type { MaskedKind } from './recording-view.ts';

/** One thing wrong in a proposal, at its field path. */
export interface EditProblem {
  readonly path: string;
  readonly message: string;
}

export interface ResolvedMasked {
  /** The payload with every placeholder replaced by its stored value. */
  readonly events: unknown;
  readonly inputs: unknown;
  readonly problems: readonly EditProblem[];
  readonly warnings: readonly string[];
}

type Fields = Readonly<Record<string, unknown>>;

/** Where a value sits in a step: enough to say what kind of field it is. */
interface Place {
  readonly step: Fields;
  readonly flat: number;
  readonly key: string;
  readonly path: string;
  readonly depth: number;
  /** Why no placeholder may be used here, when none may. */
  readonly refusal: string | null;
}

interface State {
  readonly fields: ReadonlyMap<string, MaskedField>;
  readonly used: Set<string>;
  readonly problems: EditProblem[];
  readonly fills: { place: Place; field: MaskedField }[];
  counter: number;
}

const BRANCH_KEYS = ['then', 'else', 'body'];
const CONDITION_KEYS: ReadonlySet<string> = new Set([
  'condition',
  'until',
  'where',
]);
const URL_KINDS: ReadonlySet<unknown> = new Set([
  'goto',
  'wait-for-url',
  'page-opened',
]);
const KIND_WORDS: Readonly<Record<MaskedKind, string>> = {
  'fill-value': 'a typed value',
  url: 'a URL',
  text: 'a piece of text',
};
const IN_CONDITION =
  'a masked placeholder cannot be used inside a condition or a template';

function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isPlaceholder(value: unknown): value is { masked: string } {
  return (
    isFields(value) &&
    typeof value['masked'] === 'string' &&
    Object.keys(value).every((key) => key === 'masked' || key === 'preview')
  );
}

function kindAt(place: Place): MaskedKind {
  if (place.depth > 0) return 'text';
  if (place.step['kind'] === 'fill' && place.key === 'value') {
    return 'fill-value';
  }
  return URL_KINDS.has(place.step['kind']) && place.key === 'url'
    ? 'url'
    : 'text';
}

function refuse(state: State, path: string, message: string): void {
  state.problems.push({ path, message });
}

function replace(placeholder: { masked: string }, at: Place, state: State) {
  const field = state.fields.get(placeholder.masked);
  const { path } = at;
  if (field === undefined) {
    refuse(state, path, 'names no masked field of this recording');
  } else if (at.refusal !== null) {
    refuse(state, path, at.refusal);
  } else if (kindAt(at) !== field.kind) {
    const was = KIND_WORDS[field.kind];
    refuse(
      state,
      path,
      `stands for ${was}, which cannot go in ${KIND_WORDS[kindAt(at)]}`,
    );
  } else if (field.kind === 'fill-value' && at.step['isSensitive'] !== true) {
    refuse(state, path, 'a masked typed value must stay in a sensitive fill');
  } else {
    state.used.add(field.key);
    if (field.kind === 'fill-value') state.fills.push({ place: at, field });
    return field.value;
  }
  return placeholder;
}

function resolveNode(node: unknown, at: Place, state: State): unknown {
  if (isPlaceholder(node)) return replace(node, at, state);
  const inside = { ...at, depth: at.depth + 1 };
  if (Array.isArray(node)) {
    return node.map((item: unknown, index) =>
      resolveNode(
        item,
        { ...inside, path: `${at.path}[${String(index)}]` },
        state,
      ),
    );
  }
  if (!isFields(node)) return node;
  const refusal = node['kind'] === 'template' ? IN_CONDITION : at.refusal;
  return Object.fromEntries(
    Object.entries(node).map(([key, value]) => [
      key,
      resolveNode(
        value,
        { ...inside, refusal, path: `${at.path}.${key}` },
        state,
      ),
    ]),
  );
}

function resolveStep(step: Fields, path: string, state: State): Fields {
  const flat = state.counter;
  state.counter += 1;
  const own = Object.entries(step).map(([key, value]): [string, unknown] => {
    if (BRANCH_KEYS.includes(key)) return [key, value];
    const refusal = CONDITION_KEYS.has(key) ? IN_CONDITION : null;
    const at = { step, flat, key, path: `${path}.${key}`, depth: 0, refusal };
    return [key, resolveNode(value, at, state)];
  });
  const resolved = Object.fromEntries(own);
  for (const key of BRANCH_KEYS) {
    if (key in step) {
      resolved[key] = resolveSteps(step[key], `${path}.${key}`, state);
    }
  }
  return resolved;
}

function resolveSteps(list: unknown, path: string, state: State): unknown {
  if (!Array.isArray(list)) return list;
  return list.map((step: unknown, index) =>
    isFields(step)
      ? resolveStep(step, `${path}[${String(index)}]`, state)
      : step,
  );
}

function refuseInInputs(node: unknown, path: string, state: State): void {
  if (isPlaceholder(node)) {
    refuse(state, path, 'a masked placeholder cannot be used in inputs');
  } else if (Array.isArray(node)) {
    node.forEach((item: unknown, i) => {
      refuseInInputs(item, `${path}[${String(i)}]`, state);
    });
  } else if (isFields(node)) {
    for (const [key, value] of Object.entries(node)) {
      refuseInInputs(value, `${path}.${key}`, state);
    }
  }
}

function pinOrigins(events: unknown, state: State): void {
  const origins = stepOrigins(events);
  for (const { place, field } of state.fills) {
    if ((origins[place.flat] ?? null) !== field.origin) {
      refuse(
        state,
        place.path,
        'a masked value can only be typed on the site it was recorded on',
      );
    }
  }
}

function unusedWarnings(state: State): readonly string[] {
  const steps = [...state.fields.values()]
    .filter((field) => !state.used.has(field.key))
    .map((field) => field.step);
  return [...new Set(steps)]
    .sort((a, b) => a - b)
    .map(
      (step) => `the masked value of step ${String(step)} is no longer used`,
    );
}

/**
 * Puts the stored values back where a client kept a placeholder from
 * `get_recording`. A placeholder is accepted only as a whole field of the same
 * kind, never inside a condition or a template, and a typed value only in a
 * sensitive fill on the site it was recorded on. Nothing it returns in
 * `problems` or `warnings` holds a stored value.
 */
export function resolveMasked(
  base: Recording,
  payload: { readonly events: unknown; readonly inputs: unknown },
): ResolvedMasked {
  const fields = new Map(maskedFields(base).map((f) => [f.key, f] as const));
  const state: State = {
    fields,
    used: new Set(),
    problems: [],
    fills: [],
    counter: 0,
  };
  const events = resolveSteps(payload.events, 'events', state);
  refuseInInputs(payload.inputs, 'inputs', state);
  pinOrigins(events, state);
  const { problems } = state;
  return {
    events,
    inputs: payload.inputs,
    problems,
    warnings: unusedWarnings(state),
  };
}
