import {
  flattenSteps,
  resultSteps,
} from '../../../shared/domain/recording-event.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { EditorField, EditorScreen } from '../../domain/app-state.ts';
import { maskEventJson } from '../mask-event-json.ts';
import { stepAt } from '../../domain/edit-steps.ts';
import { isSensitiveAt } from '../../domain/editor-edits.ts';
import { visibleRange } from '../../domain/list-window.ts';
import { isDirty } from '../../domain/reduce-editor.ts';
import { navigationEffects } from '../../domain/step-navigation.ts';
import { renderField } from '../field-view.ts';
import { REQUIRED, fitBody, type BodyBlock } from '../fit-body.ts';
import { formatDuration, pluralize } from '../format.ts';
import { cellWidth, clip, spread } from '../layout.ts';
import {
  BORDER_COLUMNS,
  rule,
  type RenderContext,
  type ScreenView,
} from '../screen-view.ts';
import {
  planStepColumns,
  stepDetail,
  stepRow,
  type StepMarker,
} from './editor-rows.ts';
import { browseHints, modeHints } from './editor-hints.ts';
import { dialogAnswerBlocks } from './editor-dialog-lines.ts';
import {
  formStatusBlocks,
  messageBlocks,
  required,
  type EditorView,
} from './editor-form-lines.ts';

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
const EVENT_JSON_LABEL = 'Event JSON: ';
const FIELD_LABELS: Readonly<Record<EditorField, string>> = {
  text: 'Text: ',
  url: 'URL: ',
  pause: 'Pause (s): ',
};
function summaryLine({ screen, context }: EditorView): string {
  const { durationMs } = screen.draft;
  const count = flattenSteps(screen.draft.events).length;
  const { style } = context;
  const parts = [pluralize(count, 'step'), formatDuration(durationMs)];
  if (isDirty(screen)) parts.push(style.warning('unsaved changes'));
  const position =
    count === 0 ? '' : `${String(screen.cursor.selected + 1)}/${String(count)}`;
  return spread(parts.join(' · '), style.muted(position), context.width);
}

const PREVIEW_WARNING = 'v reruns the earlier steps, with their side effects.';

function resultBlocks({ screen, context }: EditorView): BodyBlock[] {
  const names = resultSteps(screen.draft.events).map(
    (step) =>
      `${step.name} (${step.kind === 'assert' ? 'boolean' : step.type})`,
  );
  if (names.length === 0) return [];
  const line = `Results: ${sanitize(names.join(', '))}`;
  const kind = stepAt(screen.draft.events, screen.cursor.selected)?.kind;
  const isPreviewable = kind === 'assert' || kind === 'extract';
  const lines = (isPreviewable ? [line, PREVIEW_WARNING] : [line]).map((each) =>
    context.style.muted(clip(each, context.width)),
  );
  return [{ lines, rank: DETAIL_RANK }];
}

function markerOf(screen: EditorScreen, index: number): StepMarker {
  if (index !== screen.cursor.selected) return 'none';
  return screen.mode.kind === 'move' ? 'grabbed' : 'selected';
}

function stepBlocks(view: EditorView, rows: number): BodyBlock[] {
  const { screen, context, effects } = view;
  const { events } = screen.draft;
  const count = flattenSteps(events).length;
  if (count === 0) {
    const text = screen.history.length > 0 ? NO_STEPS_LEFT : NO_STEPS;
    return [required(context.style.muted(text))];
  }
  const plan = planStepColumns(context.width, count);
  const range = visibleRange(screen.cursor, { count, rows });
  return Array.from({ length: range.end - range.start }, (_, offset) => {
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

function eventJsonRow(view: EditorView): string {
  const { screen, context } = view;
  if (screen.mode.kind !== 'insert-step') return '';
  const field = {
    ...screen.mode.input,
    value: sanitize(maskEventJson(screen.mode.input.value)),
  };
  const value = renderField(
    {
      field,
      width: Math.max(1, context.width - cellWidth(EVENT_JSON_LABEL)),
      isFocused: true,
      placeholder: 'paste a full event JSON object',
      isMasked: false,
    },
    context.style,
  );
  return clip(`${context.style.bold(EVENT_JSON_LABEL)}${value}`, context.width);
}

function moveHelp({ screen, context }: EditorView): string {
  const step = String(screen.cursor.selected + 1);
  const help = `Moving step ${step}: ↑↓ to move it, enter to drop it.`;
  return context.style.accent(clip(help, context.width));
}

function deleteQuestion({ screen, context }: EditorView, count: number) {
  const { style } = context;
  const step = String(screen.cursor.selected + 1);
  const inside = pluralize(count, 'step');
  const question = `Delete step ${step} and the ${inside} inside it? [y/N]`;
  return required(clip(style.warning(style.bold(question)), context.width));
}

type StatusBuilder = (view: EditorView) => BodyBlock[];

const PLAIN_STATUS: Readonly<
  Partial<Record<EditorScreen['mode']['kind'], StatusBuilder>>
> = {
  browse: (view) => messageBlocks(view),
  move: (view) => [required(moveHelp(view)), ...messageBlocks(view)],
  edit: (view) => [required(fieldRow(view)), ...messageBlocks(view)],
  'insert-step': (view) => [
    required(eventJsonRow(view)),
    ...messageBlocks(view),
  ],
  'confirm-discard': ({ context }) => [
    required(context.style.warning(context.style.bold(DISCARD_QUESTION))),
  ],
  'dialog-answer': (view) => dialogAnswerBlocks(view),
  'confirm-delete': (view) =>
    view.screen.mode.kind === 'confirm-delete'
      ? [deleteQuestion(view, view.screen.mode.count)]
      : [],
};

function plainStatusBlocks(view: EditorView): BodyBlock[] {
  return PLAIN_STATUS[view.screen.mode.kind]?.(view) ?? [];
}

function statusBlocks(view: EditorView): BodyBlock[] {
  return formStatusBlocks(view) ?? plainStatusBlocks(view);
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
    ...resultBlocks(view),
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
    hints:
      screen.mode.kind === 'browse'
        ? browseHints(screen, context.width + BORDER_COLUMNS)
        : modeHints(screen.mode),
  };
}
