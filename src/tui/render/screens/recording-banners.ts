import type { RecordingScreen } from '../../domain/app-state.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import { clip } from '../layout.ts';
import type { RenderContext } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import { wrapText } from '../wrap-text.ts';

const CONTINUATION_INDENT = '  ';
const ELLIPSIS = '…';
const RESTART_FAILURE_PREFIX = 'Could not start over:';
const CONFIRM_RESTART =
  'Start over with the same setup? The events recorded so far are discarded. [y/N]';
const COMPACT_CONFIRM_RESTART = 'Restart; discard events? [y/N]';
const RUNNING_CRASH_NOTICE =
  'A page crashed: pause and start over, or stop and save.';
const PAUSED_CRASH_NOTICE = 'A page crashed: start over, or stop and save.';

interface CrashRecoveryState {
  readonly isPaused: boolean;
  readonly isDialogPending: boolean;
  readonly isPromptPending: boolean;
}

interface RestartFailureRows {
  readonly plain: readonly string[];
  readonly prefixed: readonly string[];
}

function dialogRecoveryKey(recovery: CrashRecoveryState): string {
  if (recovery.isPromptPending) return recovery.isPaused ? 'Ctrl+R' : 'Ctrl+P';
  return recovery.isPaused ? 'r' : 'p';
}

function dialogRecoveryInstruction(
  recovery: CrashRecoveryState,
  key: string,
): string {
  if (recovery.isPaused) return `${key} restart`;
  return recovery.isPromptPending ? `${key} pause` : 'p pause → r restart';
}

function dialogCrashNoticeLines(
  context: RenderContext,
  maxRows: number,
  recovery: CrashRecoveryState,
): string[] {
  const { style, width } = context;
  const key = dialogRecoveryKey(recovery);
  const instruction =
    maxRows === 1
      ? `Page crashed: ${key}; answer to save`
      : `Page crashed: ${dialogRecoveryInstruction(recovery, key)}`;
  const lines =
    maxRows === 1
      ? [instruction]
      : [instruction, 'Answer the dialog before saving.'];
  return lines.map((line) => style.warning(clip(line, width)));
}

function standardCrashNoticeLines(
  context: RenderContext,
  maxRows: number,
  isPaused: boolean,
): string[] {
  const { style, width } = context;
  if (maxRows === 1) {
    const keys = isPaused ? 'r restart, s save' : 'p → r restart, s save';
    return [style.warning(clip(`Page crashed: ${keys}`, width))];
  }
  const room = width - CONTINUATION_INDENT.length;
  const notice = isPaused ? PAUSED_CRASH_NOTICE : RUNNING_CRASH_NOTICE;
  return wrapText(notice, room).map((line, index) =>
    style.warning(index === 0 ? `! ${line}` : `${CONTINUATION_INDENT}${line}`),
  );
}

/** Keeps the first `maxRows` rows; a cut leaves `…` on the last one. */
function cutRows(rows: readonly string[], maxRows: number, width: number) {
  if (rows.length <= maxRows) return [...rows];
  const kept = rows.slice(0, Math.max(0, maxRows));
  const last = kept.pop();
  return last === undefined
    ? kept
    : [...kept, clip(`${last}${ELLIPSIS}`, width)];
}

/** The restart confirm, wrapped so it stays whole on a narrow screen. */
export function restartConfirmLines(
  context: RenderContext,
  maxRows: number,
): string[] {
  const { style, width } = context;
  const fullLines = wrapText(CONFIRM_RESTART, width);
  const prompt =
    fullLines.length <= maxRows ? CONFIRM_RESTART : COMPACT_CONFIRM_RESTART;
  return wrapText(prompt, width).map((line) => style.warning(style.bold(line)));
}

/** The last restart failure, wrapped and cut to the rows it may use. */
export function restartFailureLines(
  message: string,
  context: RenderContext,
  maxRows: number,
): string[] {
  const { style, width } = context;
  const room = width - CONTINUATION_INDENT.length;
  const rows = restartFailureRows(message, room);
  const visibleRows =
    rows.prefixed.length <= maxRows ? rows.prefixed : rows.plain;
  return cutRows(visibleRows, maxRows, room).map((line, index) =>
    index === 0
      ? `${style.danger('✖')} ${style.danger(line)}`
      : `${CONTINUATION_INDENT}${style.danger(line)}`,
  );
}

function restartFailureRows(
  message: string,
  width: number,
): RestartFailureRows {
  const failure = sanitize(message);
  return {
    plain: wrapText(failure, width),
    prefixed: wrapText(`${RESTART_FAILURE_PREFIX} ${failure}`, width),
  };
}

/** Counts the rows needed to show the full failure without its prefix. */
export function restartFailureRowsNeeded(
  message: string,
  context: RenderContext,
  maxRows: number,
): number {
  const room = context.width - CONTINUATION_INDENT.length;
  const { plain } = restartFailureRows(message, room);
  return Math.min(maxRows, plain.length);
}

export function crashNoticeLines(
  context: RenderContext,
  maxRows: number,
  recovery: CrashRecoveryState,
): string[] {
  if (maxRows <= 0) return [];
  return recovery.isDialogPending
    ? dialogCrashNoticeLines(context, maxRows, recovery)
    : standardCrashNoticeLines(context, maxRows, recovery.isPaused);
}

/** Seven cells less than the full labels so every key fits 40 columns. */
export function pausedHints(): KeyHint[] {
  return [
    { key: 'p', label: 'continue' },
    { key: 'r', label: 'start over' },
    { key: 's', label: 'save' },
    { key: 'x', label: 'drop' },
  ];
}

/** A capture kept by a close failure can still be saved. */
export function failedRestartHints(canSave: boolean): KeyHint[] {
  return [
    { key: 'r', label: 'try again' },
    ...(canSave ? [{ key: 's', label: 'save' }] : []),
    { key: 'x', label: 'discard' },
  ];
}

export function restartConfirmHints(): KeyHint[] {
  return [
    { key: 'y', label: 'start over' },
    { key: 'n', label: 'keep going' },
  ];
}

export function recordingHints(): KeyHint[] {
  return [
    { key: 'p', label: 'pause' },
    { key: 's', label: 'stop and save' },
    { key: 'x', label: 'discard' },
  ];
}

export function isRestartIdle(screen: RecordingScreen): boolean {
  return !screen.isRestarting && screen.restartError === null;
}
