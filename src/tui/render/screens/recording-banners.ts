import type { RecordingScreen } from '../../domain/app-state.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import { clip } from '../layout.ts';
import type { RenderContext } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import { wrapText } from '../wrap-text.ts';

const CONTINUATION_INDENT = '  ';
const ELLIPSIS = '…';
const CONFIRM_RESTART =
  'Start over with the same setup? The events recorded so far are discarded. [y/N]';
const COMPACT_CONFIRM_RESTART = 'Restart; discard events? [y/N]';
const RUNNING_CRASH_NOTICE =
  'A page crashed: pause and start over, or stop and save.';
const PAUSED_CRASH_NOTICE = 'A page crashed: start over, or stop and save.';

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
  const failure = sanitize(message);
  const text = maxRows === 1 ? failure : `Could not start over: ${failure}`;
  const rows = wrapText(text, room);
  return cutRows(rows, maxRows, room).map((line, index) =>
    index === 0
      ? `${style.danger('✖')} ${style.danger(line)}`
      : `${CONTINUATION_INDENT}${style.danger(line)}`,
  );
}

export function crashNoticeLines(
  context: RenderContext,
  maxRows: number,
  isPaused: boolean,
): string[] {
  const { style, width } = context;
  if (maxRows <= 0) return [];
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

/** Seven cells less than the full labels so every key fits 40 columns. */
export function pausedHints(): KeyHint[] {
  return [
    { key: 'p', label: 'continue' },
    { key: 'r', label: 'start over' },
    { key: 's', label: 'save' },
    { key: 'x', label: 'drop' },
  ];
}

export function failedRestartHints(): KeyHint[] {
  return [
    { key: 'r', label: 'try again' },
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
