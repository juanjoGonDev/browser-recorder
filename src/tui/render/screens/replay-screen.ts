import { formatOffset } from '../../../shared/domain/format-offset.ts';
import type { ReplayScreen } from '../../domain/app-state.ts';
import type { ReplayStepView, ReplayView } from '../../domain/app-views.ts';
import { followRange } from '../../domain/list-window.ts';
import type { Style } from '../ansi.ts';
import { describeBrowser } from '../browser-summary.ts';
import { formatDrift, formatTiming } from '../format.ts';
import { spread } from '../layout.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
import { rule } from '../screen-view.ts';
import { timelineRow, type RowDecoration } from '../timeline-list.ts';
import { warningLines } from '../warning-lines.ts';
import { wrapText } from '../wrap-text.ts';

/** Status row, browser row and the closing rule; warnings and the run log come on top. */
const HEADER_ROWS = 3;
/** Replay timing is considered good up to this much drift. */
const DRIFT_TOLERANCE_MS = 100;

const STATUS_LABELS: Readonly<Record<ReplayView['status'], string>> = {
  running: '▶ Running',
  succeeded: '✓ Finished',
  failed: '✖ Failed',
  cancelled: '■ Cancelled',
};

function driftText(driftMs: number, style: Style): string {
  const text = formatDrift(driftMs);
  return Math.abs(driftMs) > DRIFT_TOLERANCE_MS
    ? style.warning(text)
    : style.muted(text);
}

/** Drift only means something when steps run at their recorded offsets. */
function decorate(
  step: ReplayStepView | undefined,
  style: Style,
  isDriftShown: boolean,
): RowDecoration {
  const base = { isHighlighted: false, suffix: '' };
  if (step?.status === 'done') {
    const suffix =
      step.driftMs === null || !isDriftShown
        ? ''
        : driftText(step.driftMs, style);
    return { ...base, symbol: '✓', tone: 'done', suffix };
  }
  if (step?.status === 'running') {
    return { ...base, symbol: '▶', tone: 'running', isHighlighted: true };
  }
  return { ...base, symbol: '·', tone: 'pending' };
}

function focusIndex(steps: readonly ReplayStepView[]): number {
  const running = steps.find((step) => step.status === 'running');
  if (running !== undefined) return running.index;
  const done = steps.filter((step) => step.status === 'done');
  return done.at(-1)?.index ?? 0;
}

function progress(screen: ReplayScreen): string {
  const { steps, status } = screen.view;
  const reached = steps.filter((step) => step.status !== 'pending').length;
  const label = `step ${String(reached)}/${String(screen.events.length)}`;
  return status === 'running' ? label : label.replace('step ', 'steps ');
}

/** Launch notes first, then what the script itself reported. */
function allWarnings(screen: ReplayScreen): readonly string[] {
  return [...screen.warnings, ...screen.view.warnings];
}

/** Only a finished replay has a log worth pointing at. */
function runLogLines(screen: ReplayScreen, context: RenderContext): string[] {
  const { runDirectory, status } = screen.view;
  if (runDirectory === null || status === 'running') return [];
  return wrapText(`Run log: ${sanitize(runDirectory)}`, context.width).map(
    (line) => context.style.muted(line),
  );
}

/**
 * The rule that closes the header, or the failure wrapped over as many lines
 * as it needs: a block names a support ID the user must be able to read in
 * full, so it is never cut with an ellipsis.
 */
function closingLines(screen: ReplayScreen, context: RenderContext): string[] {
  const { errorMessage } = screen.view;
  if (errorMessage === null) return [rule(context)];
  const failure = `✖ ${sanitize(errorMessage)}`;
  return wrapText(failure, context.width).map((line) =>
    context.style.danger(line),
  );
}

function header(screen: ReplayScreen, context: RenderContext): string[] {
  const { style, width, nowMs } = context;
  const { view } = screen;
  const elapsed =
    view.status === 'running'
      ? `${formatOffset(nowMs - screen.startedAtMs)}  `
      : '';
  const status = style.bold(STATUS_LABELS[view.status]);
  return [
    spread(status, `${elapsed}${progress(screen)}`, width),
    style.muted(
      `${sanitize(describeBrowser(screen.browser))} · ${formatTiming(screen.timing)}`,
    ),
    ...warningLines(allWarnings(screen), context),
    ...runLogLines(screen, context),
    ...closingLines(screen, context),
  ];
}

export function renderReplayScreen(
  screen: ReplayScreen,
  context: RenderContext,
): ScreenView {
  const { events, view } = screen;
  const rows = Math.max(
    1,
    context.height -
      HEADER_ROWS -
      allWarnings(screen).length -
      runLogLines(screen, context).length -
      (closingLines(screen, context).length - 1),
  );
  const range = followRange(focusIndex(view.steps), {
    count: events.length,
    rows,
  });
  const lines = events.slice(range.start, range.end).map((_, offset) => {
    const index = range.start + offset;
    const step = view.steps.find((candidate) => candidate.index === index);
    return timelineRow(events, index, {
      width: context.width,
      style: context.style,
      decoration: decorate(
        step,
        context.style,
        screen.timing.kind === 'recorded',
      ),
    });
  });
  return {
    title: `Replay · ${sanitize(screen.name)}`,
    body: [...header(screen, context), ...lines],
    hints:
      view.status === 'running'
        ? [{ key: 'c', label: 'cancel' }]
        : [{ key: 'esc', label: 'back' }],
  };
}
