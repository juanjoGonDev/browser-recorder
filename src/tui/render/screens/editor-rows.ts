import { formatOffset } from '../../../shared/domain/format-offset.ts';
import {
  flattenSteps,
  type RecordingEvent,
} from '../../../shared/domain/recording-event.ts';
import {
  pauseBefore,
  pauseReference,
  stepAt,
} from '../../domain/edit-steps.ts';
import { formatSeconds } from '../../domain/editor-input.ts';
import { tabLabel } from '../../../shared/domain/page-order.ts';
import type { EditorMode } from '../../domain/app-state.ts';
import type { NavigationEffect } from '../../domain/step-navigation.ts';
import { describeEventDetail } from '../describe-event.ts';
import { padEnd } from '../layout.ts';
import type { RenderContext } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';

/** A step as the editor lists it: how deep it sits and where `else` starts. */
export interface StepRow {
  readonly event: RecordingEvent;
  readonly depth: number;
  readonly isElseStart: boolean;
}

/** Every step in run order with its depth; `else` starts are marked. */
export function stepRows(
  events: readonly RecordingEvent[],
  depth = 0,
): StepRow[] {
  return events.flatMap((event) => {
    const row = { event, depth, isElseStart: false };
    if (event.kind !== 'if') return [row];
    const otherwise = stepRows(event.else, depth + 1).map((inner, at) =>
      at === 0 ? { ...inner, isElseStart: true } : inner,
    );
    return [row, ...stepRows(event.then, depth + 1), ...otherwise];
  });
}

/** `grabbed` while the step is being moved. */
export type StepMarker = 'selected' | 'grabbed' | 'none';

export interface StepColumns {
  readonly numberWidth: number;
  readonly hasOffset: boolean;
  readonly hasTab: boolean;
}

export interface StepRowSpec {
  readonly events: readonly RecordingEvent[];
  readonly effects: readonly NavigationEffect[];
  readonly index: number;
  readonly marker: StepMarker;
  readonly plan: StepColumns;
  readonly context: RenderContext;
}

const MARKER_WIDTH = 1;
const OFFSET_WIDTH = 10;
const KIND_WIDTH = 13;
const TAB_WIDTH = 6;
const NAVIGATION_WIDTH = 10;
/** Below this the summary is unreadable, so the offset and tab give way. */
const MIN_SUMMARY_WIDTH = 16;
const SEPARATOR = ' · ';
const INDENT = '  ';
const NONE: NavigationEffect = { kind: 'none' };
const MARKERS: Readonly<Record<StepMarker, string>> = {
  selected: '❯',
  grabbed: '↕',
  none: ' ',
};

/** Each column takes one separator cell after it. */
function widthOf(...columns: readonly number[]): number {
  return columns.reduce((total, column) => total + column + 1, 0);
}

export function planStepColumns(width: number, count: number): StepColumns {
  const numberWidth = String(Math.max(1, count)).length;
  const base = widthOf(MARKER_WIDTH, numberWidth, KIND_WIDTH, NAVIGATION_WIDTH);
  const withTab = base + widthOf(TAB_WIDTH);
  const withOffset = withTab + widthOf(OFFSET_WIDTH);
  return {
    numberWidth,
    hasOffset: width - withOffset >= MIN_SUMMARY_WIDTH,
    hasTab: width - withTab >= MIN_SUMMARY_WIDTH,
  };
}

type EffectOf<K extends NavigationEffect['kind']> = Extract<
  NavigationEffect,
  { kind: K }
>;

/** How each effect reads; `tab` names the tab the step runs on. */
type EffectTexts = {
  readonly [K in NavigationEffect['kind']]: (
    effect: EffectOf<K>,
    tab: string,
  ) => string;
};

function stepNumber(index: number): string {
  return String(index + 1);
}

/** The navigation column; empty for a step that does not navigate. */
const COLUMN_TEXTS: EffectTexts = {
  none: () => '',
  loads: () => 'loads',
  reloads: () => 'reloads',
  back: () => 'back',
  forward: () => 'forward',
  'opens-tab': (effect) => (effect.hasOpener ? 'new tab' : 'no opener'),
  'closes-tab': () => 'closes tab',
  navigates: () => 'navigates',
  waits: (effect) =>
    effect.triggerIndex === null
      ? 'no trigger'
      : `after #${stepNumber(effect.triggerIndex)}`,
};

const WORD_TEXTS: EffectTexts = {
  none: () => 'does not navigate',
  loads: () => 'loads its URL',
  reloads: () => 'reloads the page',
  back: () => 'goes back',
  forward: () => 'goes forward',
  'opens-tab': (effect, tab) =>
    effect.hasOpener
      ? `opens ${tab}`
      : `waits for ${tab} to open, but no earlier action opens it`,
  'closes-tab': (_effect, tab) => `closes ${tab}`,
  navigates: (effect) =>
    `step ${stepNumber(effect.waitIndex)} waits for its navigation`,
  waits: (effect) =>
    effect.triggerIndex === null
      ? 'waits for a navigation no earlier step on its tab causes'
      : `waits for the navigation of step ${stepNumber(effect.triggerIndex)}`,
};

function textOf(
  texts: EffectTexts,
  effect: NavigationEffect,
  tab: string,
): string {
  const text = texts[effect.kind] as (
    value: NavigationEffect,
    tab: string,
  ) => string;
  return text(effect, tab);
}

/** A wait or a popup the replay would wait for in vain. */
function isBroken(effect: NavigationEffect): boolean {
  if (effect.kind === 'waits') return effect.triggerIndex === null;
  return effect.kind === 'opens-tab' && !effect.hasOpener;
}

function navigationCell(effect: NavigationEffect, spec: StepRowSpec): string {
  const label = textOf(COLUMN_TEXTS, effect, '');
  const cell = padEnd(label, NAVIGATION_WIDTH);
  return isBroken(effect) ? spec.context.style.warning(cell) : cell;
}

/** The summary, indented by its depth; the first `else` step says so. */
function summaryOf(row: StepRow): string {
  const opening = row.isElseStart ? 'else ' : '';
  return `${INDENT.repeat(row.depth)}${opening}${describeEventDetail(row.event)}`;
}

function cellsOf(row: StepRow, spec: StepRowSpec): string[] {
  const { event } = row;
  const { plan, context, index } = spec;
  const { style } = context;
  const effect = spec.effects[index] ?? NONE;
  const offset = `+${formatOffset(event.offsetMs)}`;
  return [
    String(index + 1).padStart(plan.numberWidth),
    ...(plan.hasOffset ? [style.muted(offset)] : []),
    style.accent(padEnd(event.kind, KIND_WIDTH)),
    ...(plan.hasTab ? [padEnd(tabLabel(event.pageId), TAB_WIDTH)] : []),
    navigationCell(effect, spec),
    summaryOf(row),
  ];
}

/** One step line of exactly the frame's width; a sensitive value is masked. */
export function stepRow(spec: StepRowSpec): string {
  // ponytail: rebuilds the rows per line, a list of rows in the spec if long recordings lag
  const row = stepRows(spec.events)[spec.index];
  const { style, width } = spec.context;
  if (row === undefined) return ' '.repeat(width);
  const marker = style.accent(MARKERS[spec.marker]);
  const line = padEnd([marker, ...cellsOf(row, spec)].join(' '), width);
  return spec.marker === 'none' ? line : style.inverse(line);
}

function pauseInWords(
  events: readonly RecordingEvent[],
  index: number,
): string {
  const pause = `${formatSeconds(pauseBefore(events, index))} s`;
  const reference = pauseReference(events, index);
  if (reference === null) return `${pause} from the start`;
  const steps = flattenSteps(events);
  const number = String(steps.indexOf(reference) + 1);
  const step = steps[index];
  const isInside =
    step !== undefined && flattenSteps([reference]).includes(step);
  return reference.kind === 'if' && !isInside
    ? `${pause} after the branches of step ${number}`
    : `${pause} after step ${number}`;
}

/** The selected step in words: where it runs, when, and what it loads. */
export function stepDetail(
  events: readonly RecordingEvent[],
  effects: readonly NavigationEffect[],
  index: number,
): string {
  const event = stepAt(events, index);
  if (event === undefined) return '';
  return [
    `Step ${String(index + 1)}`,
    tabLabel(event.pageId),
    `at +${formatOffset(event.offsetMs)}`,
    pauseInWords(events, index),
    textOf(WORD_TEXTS, effects[index] ?? NONE, tabLabel(event.pageId)),
  ].join(SEPARATOR);
}

/** The key hints of the editor: browsing, and one set per other mode. */
export const SELECT: KeyHint = { key: '↑↓', label: 'select' };
export const UNWRAP: KeyHint = { key: 'x', label: 'unwrap' };
export const OTHER: KeyHint = { key: 'o', label: 'other' };
export const UNDO: KeyHint = { key: 'u', label: 'undo' };
export const BROWSE_HINTS: readonly KeyHint[] = [
  SELECT,
  { key: 'e', label: 'edit' },
  { key: 'p', label: 'pause' },
  { key: 'm', label: 'move' },
  { key: 'i', label: 'if' },
  { key: 'd', label: 'del' },
  UNDO,
  { key: 's', label: 'save' },
  { key: 'esc', label: 'back' },
];
export const WRAP_AT = BROWSE_HINTS.findIndex((hint) => hint.key === 'i') + 1;
type ModeKind = Exclude<EditorMode['kind'], 'browse'>;
export const HINTS: Readonly<Record<ModeKind, readonly KeyHint[]>> = {
  move: [
    { key: '↑↓', label: 'move' },
    { key: 'enter', label: 'drop' },
  ],
  edit: [
    { key: 'enter', label: 'apply' },
    { key: 'esc', label: 'cancel' },
  ],
  'confirm-discard': [
    { key: 'y', label: 'discard' },
    { key: 'n', label: 'keep' },
  ],
  condition: [
    { key: '↑↓', label: 'field' },
    { key: '←→', label: 'change' },
    { key: 'ctrl+n', label: 'add' },
    { key: 'ctrl+r', label: 'remove' },
    { key: 'enter', label: 'apply' },
    { key: 'esc', label: 'cancel' },
  ],
  'confirm-delete': [
    { key: 'y', label: 'delete' },
    { key: 'n', label: 'keep' },
  ],
};
