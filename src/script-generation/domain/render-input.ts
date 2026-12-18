import type { Target } from '../../shared/domain/locator.ts';
import type { InputSource } from '../../shared/domain/recording-inputs.ts';
import type {
  Modifier,
  RecordingEvent,
  RecordingEventKind,
} from '../../shared/domain/recording-event.ts';
import { isFieldFocused, nextOffsetMs } from './input-context.ts';
import { jsBoolean, jsNumber, jsString, jsStringArray } from './js-literal.ts';
import {
  assertPageVariable,
  renderTarget,
  renderTargetChain,
} from './render-target.ts';
import { renderFillValue, renderInputSource } from './render-value.ts';

type EventOf<K extends RecordingEventKind> = Extract<
  RecordingEvent,
  { kind: K }
>;

/** The steps that run next to a step: its own list, a branch or the top. */
interface Siblings {
  readonly events: readonly RecordingEvent[];
  readonly position: number;
}

interface PlanContext {
  /** The step's number in run order, which names its plan. */
  readonly index: number;
  /** The page variable the event happened on. */
  readonly page: string;
  readonly siblings: Siblings;
  readonly dayInputs: ReadonlySet<string>;
}

const NO_DAY_INPUTS: ReadonlySet<string> = new Set();

function dayFillSource(
  event: EventOf<'fill'>,
  dayInputs: ReadonlySet<string>,
): InputSource | null {
  if (typeof event.value === 'string') return null;
  const { value } = event;
  return value.kind === 'input' && dayInputs.has(value.name) ? value : null;
}

type PlanRenderer<K extends RecordingEventKind> = (
  event: EventOf<K>,
  context: PlanContext,
) => string;

function on(context: PlanContext, target: Target): string {
  return renderTarget(context.page, target);
}

/** The runtime call that builds the plan, named after the step it belongs to. */
function declare(context: PlanContext, call: string): string {
  return `const ${inputName(context.index)} = ${call};`;
}

/** The variable that holds the plan of step `index`. */
export function inputName(index: number): string {
  return `input${jsNumber(index)}`;
}

function optionsArgument(parts: readonly string[]): string {
  return parts.length === 0 ? '' : `, { ${parts.join(', ')} }`;
}

function modifierOption(modifiers: readonly Modifier[]): string[] {
  return modifiers.length === 0
    ? []
    : [`modifiers: ${jsStringArray(modifiers)}`];
}

function renderClick(event: EventOf<'click'>, context: PlanContext): string {
  const button =
    event.button === 'left' ? [] : [`button: ${jsString(event.button)}`];
  const options = optionsArgument([
    ...button,
    ...modifierOption(event.modifiers),
  ]);
  return declare(context, `rt.click(${on(context, event.target)}${options})`);
}

function renderScroll(event: EventOf<'scroll'>, context: PlanContext): string {
  const position = `[${jsNumber(event.x)}, ${jsNumber(event.y)}]`;
  const chain =
    event.target === null ? [] : renderTargetChain(context.page, event.target);
  // The runtime scrolls from an isolated world: never code in the page's own.
  return declare(
    context,
    `rt.scroll(${context.page}, [${chain.join(', ')}], ${position})`,
  );
}

// Decided here, from the recording, so the output never depends on the run.
function focusOption(siblings: Siblings): string {
  return isFieldFocused(siblings.events, siblings.position)
    ? optionsArgument(['isFocused: true'])
    : '';
}

function renderFill(event: EventOf<'fill'>, context: PlanContext): string {
  const target = on(context, event.target);
  const focus = focusOption(context.siblings);
  const day = dayFillSource(event, context.dayInputs);
  if (day !== null) {
    const part = renderInputSource(day);
    return declare(context, `rt.fillDay(${target}, ${part}${focus})`);
  }
  const value = renderFillValue(event.value);
  return declare(context, `rt.fill(${target}, ${value}${focus})`);
}

function renderCheck(event: EventOf<'check'>, context: PlanContext): string {
  // A bad flag names its event, as an unsupported event type does.
  const flag = `checked of the event at index ${String(context.index)}`;
  const checkedLiteral = jsBoolean(event.checked, flag);
  return declare(
    context,
    `rt.check(${on(context, event.target)}, ${checkedLiteral})`,
  );
}

function renderDrag(
  event: EventOf<'drag-and-drop'>,
  context: PlanContext,
): string {
  const next = nextOffsetMs(context.siblings.events, context.siblings.position);
  const options = next === null ? '' : `, { nextOffsetMs: ${jsNumber(next)} }`;
  const source = on(context, event.source);
  return declare(
    context,
    `rt.drag(${source}, ${on(context, event.target)}${options})`,
  );
}

/**
 * The statements that act on the candidate a pick-first chose: the plan of a
 * click or a fill, built on the picked locator and performed right after.
 */
export function renderPickedPlan(
  event: EventOf<'pick-first'>,
  index: number,
): string[] {
  const picked = `pick${jsNumber(index)}.locator`;
  const { action } = event;
  const call =
    action.kind === 'click'
      ? `rt.click(${picked})`
      : `rt.fill(${picked}, ${renderFillValue(action.value)})`;
  const plan = inputName(index);
  return [`const ${plan} = ${call};`, `await ${plan}.perform();`];
}

const PLAN_RENDERERS: {
  readonly [K in RecordingEventKind]?: PlanRenderer<K>;
} = {
  click: renderClick,
  dblclick: (event, context) =>
    declare(
      context,
      `rt.dblclick(${on(context, event.target)}${optionsArgument(modifierOption(event.modifiers))})`,
    ),
  hover: (event, context) =>
    declare(context, `rt.hover(${on(context, event.target)})`),
  check: renderCheck,
  fill: renderFill,
  'select-option': (event, context) =>
    declare(
      context,
      `rt.select(${on(context, event.target)}, ${jsStringArray(event.values)})`,
    ),
  scroll: renderScroll,
  'drag-and-drop': renderDrag,
};

/**
 * The statement that builds the input plan of a step, or nothing when the
 * step is not an input. The plan holds the approach, wheel or typing that
 * runs ahead of the step's marker; the statement after the marker performs it.
 */
export function renderInputPlan(
  event: RecordingEvent,
  index: number,
  scope: {
    readonly siblings: readonly RecordingEvent[];
    readonly dayInputs?: ReadonlySet<string>;
  },
): string[] {
  const { siblings, dayInputs = NO_DAY_INPUTS } = scope;
  const renderer = (
    PLAN_RENDERERS as Readonly<
      Record<string, PlanRenderer<RecordingEventKind> | undefined>
    >
  )[event.kind];
  if (renderer === undefined) return [];
  assertPageVariable(event.pageId);
  const position = siblings.indexOf(event);
  const context = { events: siblings, position };
  const page = event.pageId;
  return [renderer(event, { index, page, siblings: context, dayInputs })];
}
