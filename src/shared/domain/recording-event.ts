import type { Condition } from './condition.ts';
import type { Target } from './locator.ts';
import type { FillValue, UrlValue } from './recording-inputs.ts';

export type PageId = `page${number}`;
export type Modifier = 'Alt' | 'Control' | 'Meta' | 'Shift';
export type DialogType = 'alert' | 'confirm' | 'prompt' | 'beforeunload';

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
      readonly action: 'accept' | 'dismiss';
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
    });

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
      : [event],
  );
}

/** Whether any step, at any depth, is an `if`. */
export function containsCondition(events: readonly RecordingEvent[]): boolean {
  return events.some((event) => event.kind === 'if');
}

/** The last recorded offset of a step and, for an `if`, both its branches. */
export function blockEndMs(event: RecordingEvent): number {
  // A reduction: a branch may hold more steps than a call takes arguments.
  return flattenSteps([event]).reduce(
    (latest, step) => Math.max(latest, step.offsetMs),
    -Infinity,
  );
}
