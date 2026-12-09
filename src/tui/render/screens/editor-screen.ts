import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type {
  EditorField,
  EditorMode,
  EditorScreen,
} from '../../domain/app-state.ts';
import { isSensitiveAt } from '../../domain/editor-edits.ts';
import { visibleRange } from '../../domain/list-window.ts';
import { isDirty } from '../../domain/reduce-editor.ts';
import {
  navigationEffects,
  type NavigationEffect,
} from '../../domain/step-navigation.ts';
import { renderField } from '../field-view.ts';
import {
  REQUIRED,
  cuttableBlock,
  fitBody,
  type BodyBlock,
} from '../fit-body.ts';
import { formatDuration, pluralize } from '../format.ts';
import { cellWidth, clip, spread } from '../layout.ts';
import { rule, type RenderContext, type ScreenView } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import {
  planStepColumns,
  stepDetail,
  stepRow,
  type StepMarker,
} from './editor-rows.ts';
import { wrappedErrorLines } from './wrapped-error.ts';

/**
 * The selected step and the status of the open mode are required; the rest
 * gives way from the lowest rank: other steps, the rule, the detail line and
 * last the summary.
 */
const ROWS_RANK = 1;
const RULE_RANK = 2;
const DETAIL_RANK = 3;
const SUMMARY_RANK = 4;
const NO_STEPS_LEFT = 'No steps left: press u to undo or esc to leave.';
const NO_STEPS = 'No steps: press esc to leave.';
const DISCARD_QUESTION = 'Discard unsaved changes? [y/N]';
const PASSWORD_LABEL = 'Password: ';
const FIELD_LABELS: Readonly<Record<EditorField, string>> = {
  text: 'Text: ',
  url: 'URL: ',
  pause: 'Pause (s): ',
};
const HINTS: Readonly<Record<EditorMode['kind'], readonly KeyHint[]>> = {
  browse: [
    { key: '↑↓', label: 'select' },
    { key: 'e', label: 'edit' },
    { key: 'p', label: 'pause' },
    { key: 'm', label: 'move' },
    { key: 'd', label: 'del' },
    { key: 'u', label: 'undo' },
    { key: 's', label: 'save' },
    { key: 'esc', label: 'back' },
  ],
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
};

interface EditorView {
  readonly screen: EditorScreen;
  readonly context: RenderContext;
  readonly effects: readonly NavigationEffect[];
}

function required(line: string): BodyBlock {
  return { lines: [line], rank: REQUIRED };
}

function summaryLine({ screen, context }: EditorView): string {
  const { events, durationMs } = screen.draft;
  const { style } = context;
  const parts = [pluralize(events.length, 'step'), formatDuration(durationMs)];
  if (isDirty(screen)) parts.push(style.warning('unsaved changes'));
  const position =
    events.length === 0
      ? ''
      : `${String(screen.cursor.selected + 1)}/${String(events.length)}`;
  return spread(parts.join(' · '), style.muted(position), context.width);
}

function markerOf(screen: EditorScreen, index: number): StepMarker {
  if (index !== screen.cursor.selected) return 'none';
  return screen.mode.kind === 'move' ? 'grabbed' : 'selected';
}

function stepBlocks(view: EditorView, rows: number): BodyBlock[] {
  const { screen, context, effects } = view;
  const { events } = screen.draft;
  if (events.length === 0) {
    const text = screen.history.length > 0 ? NO_STEPS_LEFT : NO_STEPS;
    return [required(context.style.muted(text))];
  }
  const plan = planStepColumns(context.width, events.length);
  const range = visibleRange(screen.cursor, { count: events.length, rows });
  return events.slice(range.start, range.end).map((_, offset) => {
    const index = range.start + offset;
    const marker = markerOf(screen, index);
    const line = stepRow({ events, effects, index, marker, plan, context });
    return { lines: [line], rank: marker === 'none' ? ROWS_RANK : REQUIRED };
  });
}

function detailBlocks({ screen, context, effects }: EditorView): BodyBlock[] {
  const { events } = screen.draft;
  const detail = stepDetail(events, effects, screen.cursor.selected);
  if (detail === '') return [];
  const line = context.style.muted(clip(detail, context.width));
  return [{ lines: [line], rank: DETAIL_RANK }];
}

/** A password is typed anew behind a mask; anything else is shown safely. */
function fieldRow(view: EditorView): string {
  const { screen, context } = view;
  if (screen.mode.kind !== 'edit') return '';
  const { field, input } = screen.mode;
  const isMasked =
    field === 'text' && isSensitiveAt(screen.draft, screen.cursor.selected);
  const label = isMasked ? PASSWORD_LABEL : FIELD_LABELS[field];
  const shown = isMasked ? input : { ...input, value: sanitize(input.value) };
  const value = renderField(
    {
      field: shown,
      width: Math.max(1, context.width - cellWidth(label)),
      isFocused: true,
      placeholder: '',
      isMasked,
    },
    context.style,
  );
  return clip(`${context.style.bold(label)}${value}`, context.width);
}

function messageBlocks({ screen, context }: EditorView): BodyBlock[] {
  if (screen.error !== null) {
    const lines = wrappedErrorLines(screen.error, 0, context);
    return [cuttableBlock(lines, context.width)];
  }
  if (screen.notice === null) return [];
  const notice = context.style.success(sanitize(screen.notice));
  return [required(clip(notice, context.width))];
}

function moveHelp({ screen, context }: EditorView): string {
  const step = String(screen.cursor.selected + 1);
  const help = `Moving step ${step}: ↑↓ to move it, enter to drop it.`;
  return context.style.accent(clip(help, context.width));
}

function statusBlocks(view: EditorView): BodyBlock[] {
  const { style } = view.context;
  switch (view.screen.mode.kind) {
    case 'browse':
      return messageBlocks(view);
    case 'move':
      return [required(moveHelp(view)), ...messageBlocks(view)];
    case 'edit':
      return [required(fieldRow(view)), ...messageBlocks(view)];
    case 'confirm-discard':
      return [required(style.warning(style.bold(DISCARD_QUESTION)))];
  }
}

/**
 * The blocks with as many step rows as the frame has left once the rest is
 * fitted, so the window always holds the selected step.
 */
function editorBlocks(view: EditorView): BodyBlock[] {
  const { context } = view;
  const assemble = (rows: number): BodyBlock[] => [
    { lines: [summaryLine(view)], rank: SUMMARY_RANK },
    { lines: [rule(context)], rank: RULE_RANK },
    ...stepBlocks(view, rows),
    ...detailBlocks(view),
    ...statusBlocks(view),
  ];
  const used = fitBody(assemble(1), context.height).length;
  return assemble(1 + Math.max(0, context.height - used));
}

export function renderEditorScreen(
  screen: EditorScreen,
  context: RenderContext,
): ScreenView {
  const effects = navigationEffects(screen.draft.events);
  return {
    title: `Edit · ${sanitize(screen.opened.recording.name)}`,
    body: fitBody(editorBlocks({ screen, context, effects }), context.height),
    hints: HINTS[screen.mode.kind],
  };
}
