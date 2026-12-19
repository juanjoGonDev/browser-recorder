import type { Target } from '../../shared/domain/locator.ts';
import type {
  RecordingEvent,
  RecordingEventKind,
} from '../../shared/domain/recording-event.ts';
import { inputName } from './render-input.ts';
import { jsNumber, jsString } from './js-literal.ts';
import { originAndPath } from './origin-and-path.ts';
import { assertPageVariable, renderTarget } from './render-target.ts';
import { renderUrlValue } from './render-value.ts';

type EventOf<K extends RecordingEventKind> = Extract<
  RecordingEvent,
  { kind: K }
>;

interface StepContext {
  readonly index: number;
  /** The page variable the event happened on. */
  readonly page: string;
  /** Whether the page variable is already declared, for a tab a branch opens. */
  readonly isDeclared: boolean;
}

type Renderer<K extends RecordingEventKind> = (
  event: EventOf<K>,
  context: StepContext,
) => string[];

const FIRST_PAGE = 'page1';

function on(context: StepContext, target: Target): string {
  return renderTarget(context.page, target);
}

function renderPress(event: EventOf<'press'>, context: StepContext): string[] {
  const subject =
    event.target === null
      ? `${context.page}.keyboard`
      : on(context, event.target);
  return [`await ${subject}.press(${jsString(event.key)});`];
}

function renderPageOpened(
  event: EventOf<'page-opened'>,
  context: StepContext,
): string[] {
  // The first page exists before the clock starts, so it has no step code.
  if (context.page === FIRST_PAGE) return [];
  const creation =
    event.cause === 'action' ? 'rt.nextPage()' : 'context.newPage()';
  const declaration = context.isDeclared ? '' : 'const ';
  return [`${declaration}${context.page} = await ${creation};`];
}

function performPlan(_event: RecordingEvent, context: StepContext): string[] {
  return [`await ${inputName(context.index)}.perform();`];
}

type BlockKind = 'if' | 'repeat' | 'pick-first' | 'assert' | 'extract';

/** A block kind is rendered by `generate-script`. */
const RENDERERS: {
  readonly [K in Exclude<RecordingEventKind, BlockKind>]: Renderer<K>;
} = {
  goto: (event, { page }) => [
    `await ${page}.goto(${renderUrlValue(event.url)});`,
  ],
  // Waits for a NEW navigation armed before the triggering action: waitForURL
  // would resolve at once when the page already shows that URL.
  'wait-for-url': (event, { page }) => [
    `await rt.waitForNavigation(${page}, ${jsString(originAndPath(event.url))});`,
  ],
  reload: (_event, { page }) => [`await ${page}.reload();`],
  'go-back': (_event, { page }) => [`await ${page}.goBack();`],
  'go-forward': (_event, { page }) => [`await ${page}.goForward();`],
  'page-closed': (_event, { page }) => [`await ${page}.close();`],
  // An input step builds its plan ahead of the marker (render-input) and
  // performs it after: the approach, wheel or typing runs in the plan, the
  // final Patchright call in `perform`.
  click: performPlan,
  dblclick: performPlan,
  hover: performPlan,
  check: performPlan,
  fill: performPlan,
  'select-option': performPlan,
  press: renderPress,
  scroll: performPlan,
  'drag-and-drop': performPlan,
  // The click that opens the chooser is answered by the page's file queue.
  'set-input-files': (_event, { index }) => [
    `await rt.filesSet(${jsNumber(index)});`,
  ],
  // Dialogs are answered by the handler registered when the page was created.
  dialog: () => [],
  'page-opened': renderPageOpened,
};

/**
 * The statements that perform one recorded event. Scheduling and the progress
 * marker are added by the caller; this only maps the event to Patchright code.
 */
export function renderStep(
  event: RecordingEvent,
  index: number,
  isDeclared = false,
): string[] {
  const renderer = (
    RENDERERS as Readonly<
      Record<string, Renderer<RecordingEventKind> | undefined>
    >
  )[event.kind];
  if (renderer === undefined) {
    throw new Error(
      `Unsupported event type ${jsString(event.kind)} at index ${index}`,
    );
  }
  assertPageVariable(event.pageId);
  return renderer(event, { index, page: event.pageId, isDeclared });
}
