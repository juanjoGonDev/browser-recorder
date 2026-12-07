import { formatOffset } from '../../../shared/domain/format-offset.ts';
import type { RecordingScreen } from '../../domain/app-state.ts';
import { followRange } from '../../domain/list-window.ts';
import { renderField } from '../field-view.ts';
import { pluralize } from '../format.ts';
import { describeBrowser } from '../browser-summary.ts';
import { spread } from '../layout.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
import { rule } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import { NO_DECORATION, timelineRow } from '../timeline-list.ts';
import { warningLines } from '../warning-lines.ts';
import {
  crashNoticeLines,
  failedRestartHints,
  isRestartIdle,
  pausedHints,
  recordingHints,
  restartConfirmHints,
  restartConfirmLines,
  restartFailureLines,
  restartFailureRowsNeeded,
} from './recording-banners.ts';

/** Title row, browser row and the closing rule; warnings come on top. */
const HEADER_ROWS = 3;
const ANSWER_LABEL = 'Answer: ';

/** Zero while the draft is empty, frozen while paused, running otherwise. */
function elapsedMs(screen: RecordingScreen, nowMs: number): number {
  if (!isRestartIdle(screen)) return 0;
  return (screen.pausedAtMs ?? nowMs) - screen.startedAtMs;
}

function status(screen: RecordingScreen, context: RenderContext): string {
  const { style } = context;
  if (screen.restartError !== null) {
    return style.danger(style.bold('FAILED'));
  }
  return screen.pausedAtMs === null
    ? `${style.danger('●')} ${style.bold('REC')}`
    : style.warning(style.bold('PAUSED'));
}

function header(
  screen: RecordingScreen,
  context: RenderContext,
  warnings: readonly string[],
): string[] {
  const { style, width, nowMs } = context;
  const count = pluralize(screen.events.length, 'event');
  const elapsed = formatOffset(elapsedMs(screen, nowMs));
  const left = `${status(screen, context)}  ${sanitize(screen.name)}`;
  const masked = screen.events.filter(
    (event) => event.kind === 'fill' && event.isSensitive,
  ).length;
  const note =
    masked === 0
      ? ''
      : style.warning(`${pluralize(masked, 'sensitive value')} masked`);
  const summary = style.muted(sanitize(describeBrowser(screen.browser)));
  return [
    spread(left, `${elapsed}  ${count}`, width),
    spread(summary, note, width),
    ...warnings,
    rule(context),
  ];
}

function stateBanner(
  screen: RecordingScreen,
  context: RenderContext,
  maxRows: number,
): string[] {
  const { style, width } = context;
  const dialog = screen.pendingDialog;
  if (screen.isStopping) return [style.muted('Saving the recording…')];
  if (screen.isRestarting) return [style.muted('Starting over…')];
  if (screen.isConfirmingRestart) {
    return restartConfirmLines(context, maxRows);
  }
  if (screen.isConfirmingDiscard) {
    return [style.warning(style.bold('Discard this recording? [y/N]'))];
  }
  if (screen.restartError !== null) {
    return restartFailureLines(screen.restartError, context, maxRows);
  }
  if (dialog === null) return [];
  const title = `${style.warning('!')} ${dialog.dialogType} dialog: "${sanitize(dialog.message)}"`;
  if (dialog.dialogType !== 'prompt') return [title];
  const field = renderField(
    {
      field: screen.promptText,
      width: width - ANSWER_LABEL.length,
      isFocused: true,
      placeholder: '',
    },
    style,
  );
  return [title, `${ANSWER_LABEL}${field}`];
}

/** The crash notice only fits next to a state banner when rows are left. */
function banner(
  screen: RecordingScreen,
  context: RenderContext,
  maxRows: number,
): string[] {
  const lines = stateBanner(screen, context, maxRows);
  if (
    !screen.hasCrashedPage ||
    screen.isStopping ||
    screen.isRestarting ||
    screen.restartError !== null ||
    screen.isConfirmingDiscard ||
    screen.isConfirmingRestart
  ) {
    return lines;
  }
  const notice = crashNoticeLines(context, maxRows - lines.length, {
    isPaused: screen.pausedAtMs !== null,
    isDialogPending: screen.pendingDialog !== null,
    isPromptPending: screen.pendingDialog?.dialogType === 'prompt',
  });
  return lines.length + notice.length <= maxRows
    ? [...notice, ...lines]
    : lines;
}

function restartHints(screen: RecordingScreen): KeyHint[] | null {
  if (screen.isRestarting) return [];
  if (screen.isConfirmingRestart) return restartConfirmHints();
  const isFailedAndIdle =
    screen.restartError !== null && !screen.isConfirmingDiscard;
  return isFailedAndIdle ? failedRestartHints() : null;
}

function pendingDialogHints(screen: RecordingScreen): KeyHint[] {
  const isPaused = screen.pausedAtMs !== null;
  if (screen.pendingDialog?.dialogType === 'prompt') {
    return isPaused
      ? [
          { key: 'ctrl+p', label: 'go' },
          { key: 'ctrl+r', label: 'reset' },
          { key: 'enter', label: 'yes' },
          { key: 'esc', label: 'no' },
        ]
      : [
          { key: 'ctrl+p', label: 'pause' },
          { key: 'enter', label: 'accept' },
          { key: 'esc', label: 'dismiss' },
        ];
  }
  return isPaused
    ? [
        { key: 'p', label: 'continue' },
        { key: 'r', label: 'restart' },
        { key: 'a', label: 'accept' },
        { key: 'd', label: 'dismiss' },
      ]
    : [
        { key: 'p', label: 'pause' },
        { key: 'a', label: 'accept' },
        { key: 'd', label: 'dismiss' },
      ];
}

function hintsFor(screen: RecordingScreen): KeyHint[] {
  if (screen.isStopping) return [];
  const restart = restartHints(screen);
  if (restart !== null) return restart;
  if (screen.isConfirmingDiscard) {
    return [
      { key: 'y', label: 'discard' },
      { key: 'n', label: 'keep recording' },
    ];
  }
  if (screen.pendingDialog !== null) return pendingDialogHints(screen);
  return screen.pausedAtMs === null ? recordingHints() : pausedHints();
}

function eventRows(
  screen: RecordingScreen,
  context: RenderContext,
  rows: number,
): string[] {
  const { events } = screen;
  if (rows <= 0) return [];
  if (events.length === 0) {
    return [
      context.style.muted('Waiting for your first action in the browser…'),
    ];
  }
  const range = followRange(null, { count: events.length, rows });
  return events.slice(range.start, range.end).map((_, offset) =>
    timelineRow(events, range.start + offset, {
      width: context.width,
      style: context.style,
      decoration: NO_DECORATION,
    }),
  );
}

function hasVisibleCrashNotice(screen: RecordingScreen): boolean {
  return (
    screen.hasCrashedPage &&
    !screen.isStopping &&
    !screen.isRestarting &&
    screen.restartError === null &&
    !screen.isConfirmingDiscard &&
    !screen.isConfirmingRestart
  );
}

function warningBudget(
  screen: RecordingScreen,
  warningRows: readonly string[],
  context: RenderContext,
): number {
  const { height } = context;
  if (screen.restartError !== null) {
    const failureRows = restartFailureRowsNeeded(
      screen.restartError,
      context,
      height,
    );
    const timelineRows = screen.events.length > 0 ? 1 : 0;
    return Math.max(0, height - HEADER_ROWS - failureRows - timelineRows);
  }
  if (screen.isConfirmingRestart) return Math.max(0, height - HEADER_ROWS - 1);
  if (screen.isRestarting) return Math.max(0, height - HEADER_ROWS - 2);
  if (!hasVisibleCrashNotice(screen)) return warningRows.length;
  const dialogRows =
    screen.pendingDialog?.dialogType === 'prompt'
      ? 2
      : screen.pendingDialog === null
        ? 0
        : 1;
  return Math.max(0, height - HEADER_ROWS - dialogRows - 2);
}

export function renderRecordingScreen(
  screen: RecordingScreen,
  context: RenderContext,
): ScreenView {
  const warningRows = warningLines(screen.warnings, context);
  const maxWarningRows = warningBudget(screen, warningRows, context);
  const compactWarnings = compactWarningRows({
    warnings: screen.warnings,
    warningRows,
    budget: maxWarningRows,
    context,
  });
  const headerRows = HEADER_ROWS + compactWarnings.length;
  const shouldReserveTimelineRow =
    screen.events.length > 0 || screen.restartError === null;
  const reservedTimelineRows = shouldReserveTimelineRow ? 1 : 0;
  const maxBanner = Math.max(
    1,
    context.height - headerRows - reservedTimelineRows,
  );
  const bannerLines = banner(screen, context, maxBanner);
  const rows = Math.max(0, context.height - headerRows - bannerLines.length);
  return {
    title: 'Recording',
    body: [
      ...header(screen, context, compactWarnings),
      ...eventRows(screen, context, rows),
      ...bannerLines,
    ],
    hints: hintsFor(screen),
  };
}

interface CompactWarningRowsInput {
  readonly warnings: readonly string[];
  readonly warningRows: readonly string[];
  readonly budget: number;
  readonly context: RenderContext;
}

function compactWarningRows({
  warnings,
  warningRows,
  budget,
  context,
}: CompactWarningRowsInput): string[] {
  if (warningRows.length <= budget) return [...warningRows];
  if (budget === 0) return [];
  const visibleCount = budget - 1;
  const hiddenCount = warnings.length - visibleCount;
  return [
    ...warningRows.slice(0, visibleCount),
    ...warningLines([`${pluralize(hiddenCount, 'warning')} hidden`], context),
  ];
}
