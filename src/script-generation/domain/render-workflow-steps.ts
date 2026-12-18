import {
  blockEndMs,
  flattenSteps,
  type RecordingEvent,
} from '../../shared/domain/recording-event.ts';
import { jsNumber, jsString } from './js-literal.ts';
import { renderCheckFunction, renderPredicate } from './render-condition.ts';
import { renderPickedPlan } from './render-input.ts';
import { pageVariable, renderTarget } from './render-target.ts';

type PickFirst = Extract<RecordingEvent, { kind: 'pick-first' }>;
type Repeat = Extract<RecordingEvent, { kind: 'repeat' }>;

/** What a block takes from the script around it. */
export interface BlockTools {
  /** The `rt.at(...)` call that waits for a step's recorded pause. */
  readonly wait: (event: RecordingEvent, index: number) => string;
  /** The lines of a list of steps numbered in run order from `first`. */
  readonly steps: (
    events: readonly RecordingEvent[],
    first: number,
  ) => string[];
}

const INDENT = '  ';

function indent(lines: readonly string[]): string[] {
  return lines.map((line) => `${INDENT}${line}`);
}

function renderSpec(fields: readonly (readonly [string, string])[]): string {
  return `{ ${fields.map(([name, value]) => `${name}: ${value}`).join(', ')} }`;
}

/**
 * A repeat: the loop checks `until` before every iteration and once more
 * after the last, runs the body while it does not hold, and the clock then
 * moves past the whole block as it does after an `if`.
 */
export function renderRepeatBlock(
  event: Repeat,
  index: number,
  tools: BlockTools,
): string[] {
  const page = pageVariable(event.pageId);
  const bodySize = flattenSteps(event.body).length;
  const retryWhen = event.retryWhen;
  const spec = renderSpec([
    ['page', page],
    ['step', jsNumber(index)],
    ['body', `[${jsNumber(index + 1)}, ${jsNumber(index + bodySize)}]`],
    ['startMs', jsNumber(event.offsetMs)],
    ['maxIterations', jsNumber(event.maxIterations)],
    ['windowMs', jsNumber(event.until.windowMs)],
    ...(retryWhen === undefined
      ? []
      : [['retryWindowMs', jsNumber(retryWhen.windowMs)] as const]),
    ['ifExhausted', jsString(event.ifExhausted)],
  ]);
  const until = renderPredicate(event.until.predicate, { page, item: null });
  const retry =
    retryWhen === undefined
      ? []
      : [
          `${INDENT}evaluateRetry: async (probe) => ${renderPredicate(retryWhen.predicate, { page, item: null })},`,
        ];
  return [
    `await ${tools.wait(event, index)}; rt.mark(${jsNumber(index)});`,
    'await rt.repeat({',
    `${INDENT}spec: ${spec},`,
    `${INDENT}evaluate: async (probe) => ${until},`,
    ...retry,
    `${INDENT}body: async () => {`,
    ...indent(indent(tools.steps(event.body, index + 1))),
    `${INDENT}},`,
    '});',
    `rt.reach(${jsNumber(blockEndMs(event))});`,
  ];
}

/**
 * A pick-first: the marker comes before the scan, so the step shows running
 * while it looks; the click or the fill then runs through the input plan of a
 * recorded step on the chosen candidate.
 */
export function renderPickBlock(
  event: PickFirst,
  index: number,
  tools: BlockTools,
): string[] {
  const page = pageVariable(event.pageId);
  const picked = `pick${jsNumber(index)}`;
  const spec = renderSpec([
    ['page', page],
    ['step', jsNumber(index)],
    ['windowMs', jsNumber(event.windowMs)],
    ['maxCandidates', jsNumber(event.maxCandidates)],
    ['ifNone', jsString(event.ifNone)],
  ]);
  const target = renderTarget(page, event.target);
  const where = renderCheckFunction(event.where);
  return [
    `await ${tools.wait(event, index)}; rt.mark(${jsNumber(index)});`,
    `const ${picked} = await rt.pick(${spec}, ${target}, ${where});`,
    `if (${picked} !== null) {`,
    ...indent(renderPickedPlan(event, index)),
    '}',
  ];
}
