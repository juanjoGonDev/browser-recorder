import type { CandidateCheck, Condition } from './condition.ts';
import type { Target } from './locator.ts';
import type { FillValue, UrlValue } from './recording-inputs.ts';
import type { AssertStepFields, ExtractStepFields } from './result-step.ts';

export type PageId = `page${number}`;
export type Modifier = 'Alt' | 'Control' | 'Meta' | 'Shift';
export type DialogAction = 'accept' | 'dismiss';
export type DialogType = 'alert' | 'confirm' | 'prompt' | 'beforeunload';

export interface DialogQuestion {
  readonly dialogType: DialogType;
  readonly message: string;
  readonly defaultValue: string;
}

export interface IdentifiedDialog extends DialogQuestion {
  readonly id: number;
}

export interface DialogAnswer {
  readonly action: DialogAction;
  readonly promptText: string | null;
}

export interface DialogReply extends DialogAnswer {
  readonly dialogId: number;
}

interface Base<K extends string> {
  readonly kind: K;
  /** Milliseconds from session start, non-decreasing across events. */
  readonly offsetMs: number;
  readonly pageId: PageId;
}

/** One recorded user action. The order of the array is the replay order. */
export type RecordingEvent =
  | (Base<'goto'> & { readonly url: UrlValue })
  // Matched on origin and pathname only.
  | (Base<'wait-for-url'> & { readonly url: string })
  | Base<'reload'>
  | Base<'go-back'>
  | Base<'go-forward'>
  | Base<'page-closed'>
  | (Base<'click'> & {
      readonly target: Target;
      readonly button: 'left' | 'middle' | 'right';
      readonly modifiers: readonly Modifier[];
    })
  | (Base<'dblclick'> & {
      readonly target: Target;
      readonly modifiers: readonly Modifier[];
    })
  | (Base<'hover'> & { readonly target: Target })
  | (Base<'check'> & { readonly target: Target; readonly checked: boolean })
  | (Base<'fill'> & {
      readonly target: Target;
      readonly value: FillValue;
      readonly isSensitive: boolean;
    })
  | (Base<'select-option'> & {
      readonly target: Target;
      readonly values: readonly string[];
    })
  // `key` is canonical, e.g. 'Control+Shift+K'.
  | (Base<'press'> & { readonly target: Target | null; readonly key: string })
  | (Base<'scroll'> & {
      readonly target: Target | null;
      readonly x: number;
      readonly y: number;
    })
  | (Base<'drag-and-drop'> & {
      readonly source: Target;
      readonly target: Target;
    })
  | (Base<'set-input-files'> & { readonly fileNames: readonly string[] })
  | (Base<'dialog'> & {
      readonly dialogType: DialogType;
      readonly message: string;
      readonly defaultValue: string;
      readonly ordinal: number;
      readonly action: DialogAction | null;
      readonly promptText: string | null;
    })
  | (Base<'page-opened'> & {
      readonly openerPageId: PageId | null;
      readonly cause: 'action' | 'user';
      readonly url: string;
    })
  /** Runs `then` when the condition holds on its tab, else `else`. */
  | (Base<'if'> & {
      readonly condition: Condition;
      readonly then: readonly RecordingEvent[];
      readonly else: readonly RecordingEvent[];
    })
  /** Acts on the first candidate of `target` that satisfies `where`. */
  | (Base<'pick-first'> & {
      /** Every candidate: `nth` is null. */
      readonly target: Target;
      readonly where: CandidateCheck;
      readonly action:
        | { readonly kind: 'click' }
        | { readonly kind: 'fill'; readonly value: FillValue };
      readonly windowMs: number;
      readonly maxCandidates: number;
      readonly ifNone: 'fail' | 'skip';
    })
  /** Runs `body` until the condition holds, at most `maxIterations` times. */
  | (Base<'repeat'> & {
      readonly until: Condition;
      /** Expected page state required before another body is attempted. */
      readonly retryWhen?: Condition;
      readonly maxIterations: number;
      readonly ifExhausted: 'fail' | 'continue';
      readonly body: readonly RecordingEvent[];
    })
  | (Base<'assert'> & AssertStepFields)
  | (Base<'extract'> & ExtractStepFields);

export type RecordingEventKind = RecordingEvent['kind'];

/**
 * Every step in run order: an `if`, then its `then` steps, then its `else`
 * steps. A step's position here is its number in the script, the progress
 * markers, the CLI and the run log.
 */
export function flattenSteps(
  events: readonly RecordingEvent[],
): readonly RecordingEvent[] {
  return events.flatMap((event) =>
    event.kind === 'if'
      ? [event, ...flattenSteps(event.then), ...flattenSteps(event.else)]
      : event.kind === 'repeat'
        ? [event, ...flattenSteps(event.body)]
        : [event],
  );
}

const WORKFLOW_KINDS: ReadonlySet<RecordingEventKind> = new Set([
  'if',
  'repeat',
  'pick-first',
]);

/** Whether any step is an `if`, a `repeat` or a `pick-first`: version 3. */
export function containsCondition(events: readonly RecordingEvent[]): boolean {
  return events.some((event) => WORKFLOW_KINDS.has(event.kind));
}

const RESULT_KINDS: ReadonlySet<RecordingEventKind> = new Set([
  'assert',
  'extract',
]);

export function isResultStep(
  event: RecordingEvent,
): event is Extract<RecordingEvent, { kind: 'assert' | 'extract' }> {
  return RESULT_KINDS.has(event.kind);
}

/** The result steps of a tree in run order. */
export function resultSteps(
  events: readonly RecordingEvent[],
): readonly Extract<RecordingEvent, { kind: 'assert' | 'extract' }>[] {
  return flattenSteps(events).filter(isResultStep);
}

/** The last recorded offset of a step and, for an `if`, both its branches. */
export function blockEndMs(event: RecordingEvent): number {
  // A reduction: a branch may hold more steps than a call takes arguments.
  return flattenSteps([event]).reduce(
    (latest, step) => Math.max(latest, step.offsetMs),
    -Infinity,
  );
}
