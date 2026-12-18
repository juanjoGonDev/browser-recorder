import {
  DEFAULT_MAX_ITERATIONS,
  DEFAULT_WINDOW_MS,
  MAX_BRANCH_DEPTH,
  MAX_ITERATIONS,
  MAX_REPEAT_BODY_STEPS,
  MAX_REPEAT_OBSERVATION_MS,
} from '../../shared/domain/condition.ts';
import {
  flattenSteps,
  type RecordingEvent,
  type RecordingEventKind,
} from '../../shared/domain/recording-event.ts';
import { failRecording as fail } from '../../shared/domain/recording-format-error.ts';
import {
  readCandidateCheck,
  readEveryMatch,
  readMaxCandidates,
} from './parse-candidate-check.ts';
import { parseCondition } from './parse-condition.ts';
import {
  child,
  nodeOf,
  pathOf,
  pickOr,
  readWindow,
  type Node,
} from './parse-leaves.ts';
import { readFillValue } from './parse-value-sources.ts';

type PickFirst = Extract<RecordingEvent, { kind: 'pick-first' }>;
type Repeat = Extract<RecordingEvent, { kind: 'repeat' }>;

/** Where a repeat's body is read, and how deep the repeat itself sits. */
export interface BodyContext {
  readonly depth: number;
  readonly readBody: (
    value: unknown,
    field: string,
    depth: number,
  ) => readonly RecordingEvent[];
}

/** Steps that change the set of tabs or wait for the page's own prompts. */
const FORBIDDEN_IN_BODY: ReadonlySet<RecordingEventKind> = new Set([
  'page-opened',
  'page-closed',
  'dialog',
  'set-input-files',
  'repeat',
]);

function readAction(node: Node): PickFirst['action'] {
  const kind = pickOr(node, 'kind', {
    allowed: ['click', 'fill'],
    fallback: 'click',
  });
  if (kind === 'click') return { kind };
  return {
    kind,
    value: readFillValue(node.fields['value'], pathOf(node, 'value')),
  };
}

/** A `pick-first` step read to its last field; omitted limits take defaults. */
export function readPickFirst(
  fields: Readonly<Record<string, unknown>>,
  field: string,
): PickFirst {
  const node = nodeOf(fields, field);
  return {
    ...(fields as unknown as PickFirst),
    target: readEveryMatch(node, 'target'),
    where: readCandidateCheck(child(node, 'where')),
    action: readAction(child(node, 'action')),
    windowMs: readWindow(node, DEFAULT_WINDOW_MS),
    maxCandidates: readMaxCandidates(node),
    ifNone: pickOr(node, 'ifNone', {
      allowed: ['fail', 'skip'],
      fallback: 'fail',
    }),
  };
}

function readIterations(node: Node, windowMs: number): number {
  const value = node.fields['maxIterations'] ?? DEFAULT_MAX_ITERATIONS;
  const isCount =
    Number.isInteger(value) &&
    Number(value) >= 1 &&
    Number(value) <= MAX_ITERATIONS;
  if (!isCount) {
    return fail(
      pathOf(node, 'maxIterations'),
      `a whole number from 1 to ${String(MAX_ITERATIONS)}`,
    );
  }
  // until is checked once more after the last iteration.
  if (((value as number) + 1) * windowMs > MAX_REPEAT_OBSERVATION_MS) {
    return fail(
      pathOf(node, 'maxIterations'),
      `small enough that (iterations + 1) times the window of ${String(windowMs)} ms stay within ${String(MAX_REPEAT_OBSERVATION_MS)} ms`,
    );
  }
  return value as number;
}

function checkBody(body: readonly RecordingEvent[], field: string): void {
  const flat = flattenSteps(body);
  if (flat.length === 0 || flat.length > MAX_REPEAT_BODY_STEPS) {
    fail(field, `a list of 1 to ${String(MAX_REPEAT_BODY_STEPS)} steps`);
  }
  const forbidden = flat.find((step) => FORBIDDEN_IN_BODY.has(step.kind));
  if (forbidden !== undefined) {
    fail(field, `free of ${forbidden.kind} steps`);
  }
}

/** A `repeat` step read to its last field, its body included. */
export function readRepeat(
  fields: Readonly<Record<string, unknown>>,
  field: string,
  context: BodyContext,
): Repeat {
  if (context.depth >= MAX_BRANCH_DEPTH) {
    return fail(
      field,
      `a repeat nested at most ${String(MAX_BRANCH_DEPTH)} deep`,
    );
  }
  const node = nodeOf(fields, field);
  const until = parseCondition(fields['until'], pathOf(node, 'until'));
  const maxIterations = readIterations(node, until.windowMs);
  const ifExhausted = pickOr(node, 'ifExhausted', {
    allowed: ['fail', 'continue'],
    fallback: 'fail',
  });
  const bodyField = pathOf(node, 'body');
  const body = context.readBody(fields['body'], bodyField, context.depth + 1);
  checkBody(body, bodyField);
  return {
    ...(fields as unknown as Repeat),
    until,
    maxIterations,
    ifExhausted,
    body,
  };
}
