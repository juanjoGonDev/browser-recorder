import {
  describeNotFound,
  stepNote,
} from '../../../shared/domain/describe-outcome.ts';
import { formatOffset } from '../../../shared/domain/format-offset.ts';
import type { RecordingEvent } from '../../../shared/domain/recording-event.ts';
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
import { REQUIRED, fitBody, type BodyBlock } from '../fit-body.ts';
import { runLogLines } from '../run-log-lines.ts';
import { warningLines } from '../warning-lines.ts';
import { failureLines } from '../failure-lines.ts';
import { replayDialogHints, replayDialogLines } from './replay-dialog-lines.ts';

const STATUS_ROWS = 1;
const STEPS_RANK = 1;
const RULE_RANK = 2;
const WARNING_RANK = 3;
const BROWSER_RANK = 4;
const RUN_LOG_RANK = 5;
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

interface RowContext {
  readonly style: Style;
  readonly isDriftShown: boolean;
  readonly event: RecordingEvent | undefined;
}

/** What a loop or a pick did, then the drift when it means something. */
function doneSuffix(step: ReplayStepView, context: RowContext): string {
  const { style, isDriftShown, event } = context;
  const note = event === undefined ? '' : stepNote(event, step);
  const drift =
    step.driftMs === null || !isDriftShown
      ? ''
      : driftText(step.driftMs, style);
  return [note === '' ? '' : style.muted(note), drift]
    .filter((part) => part !== '')
    .join('  ');
}

/** Drift only means something when steps run at their recorded offsets. */
function decorate(
  step: ReplayStepView | undefined,
  context: RowContext,
): RowDecoration {
  const { style, event } = context;
  const base = { isHighlighted: false, suffix: '' };
  if (step?.status === 'done') {
    return {
      ...base,
      symbol: '✓',
      tone: 'done',
      suffix: doneSuffix(step, context),
    };
  }
  if (step?.status === 'running') {
    const note = event === undefined ? '' : stepNote(event, step);
    const suffix = note === '' ? '' : style.muted(note);
    return {
      ...base,
      symbol: '▶',
      tone: 'running',
      isHighlighted: true,
      suffix,
    };
  }
  if (step?.status === 'skipped') {
    return {
      ...base,
      symbol: '–',
      tone: 'pending',
      suffix: style.muted('skipped'),
    };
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
function runLogBlock(
  screen: ReplayScreen,
  context: RenderContext,
  rows: number,
): string[] {
  const { runDirectory, status } = screen.view;
  if (runDirectory === null || status === 'running') return [];
  return runLogLines(runDirectory, rows, context);
}

/** The failure in a few rows, or the rule that closes the header. */
function closingLines(screen: ReplayScreen, context: RenderContext): string[] {
  const { errorMessage, notFound } = screen.view;
  if (errorMessage === null) return [rule(context)];
  // Nothing matched is told by the step, not by the script's own message.
  const text =
    notFound == null
      ? errorMessage
      : describeNotFound(notFound, screen.events[notFound.step]);
  return failureLines(text, context.width).map((line) =>
    context.style.danger(line),
  );
}

interface HeaderBlocks {
  readonly blocks: readonly BodyBlock[];
  readonly height: number;
}

function statusRow(screen: ReplayScreen, context: RenderContext): string {
  const { style, width, nowMs } = context;
  const { view } = screen;
  const elapsed =
    view.status === 'running'
      ? `${formatOffset(nowMs - screen.startedAtMs)}  `
      : '';
  const status = style.bold(STATUS_LABELS[view.status]);
  return spread(status, `${elapsed}${progress(screen)}`, width);
}

function browserRow(screen: ReplayScreen, context: RenderContext): string {
  const browser = sanitize(describeBrowser(screen.browser));
  return context.style.muted(`${browser} · ${formatTiming(screen.timing)}`);
}

/**
 * Failure rows are required; the run log gives way to nothing but them, then
 * the browser row, the warnings and the closing rule go, then the step rows.
 */
function headerBlocks(
  screen: ReplayScreen,
  context: RenderContext,
): HeaderBlocks {
  const closing = closingLines(screen, context);
  const closingRank = screen.view.errorMessage === null ? RULE_RANK : REQUIRED;
  const runLog = runLogBlock(
    screen,
    context,
    context.height - STATUS_ROWS - closing.length,
  );
  const blocks: BodyBlock[] = [
    { lines: [statusRow(screen, context)], rank: REQUIRED },
    { lines: replayDialogLines(screen, context), rank: REQUIRED },
    { lines: [browserRow(screen, context)], rank: BROWSER_RANK },
    ...warningLines(allWarnings(screen), context).map((line) => ({
      lines: [line],
      rank: WARNING_RANK,
    })),
    { lines: runLog, rank: RUN_LOG_RANK },
    { lines: closing, rank: closingRank },
  ];
  return { blocks, height: heightOf(blocks) };
}

const heightOf = (blocks: readonly BodyBlock[]): number =>
  blocks.reduce((total, block) => total + block.lines.length, 0);

export function renderReplayScreen(
  screen: ReplayScreen,
  context: RenderContext,
): ScreenView {
  const { events, view } = screen;
  const header = headerBlocks(screen, context);
  const range = followRange(focusIndex(view.steps), {
    count: events.length,
    rows: Math.max(1, context.height - header.height),
  });
  const stepBlocks = events.slice(range.start, range.end).map((_, offset) => {
    const index = range.start + offset;
    const step = view.steps.find((candidate) => candidate.index === index);
    return {
      lines: [
        timelineRow(events, index, {
          width: context.width,
          style: context.style,
          decoration: decorate(step, {
            style: context.style,
            isDriftShown: screen.timing.kind === 'recorded',
            event: events[index],
          }),
        }),
      ],
      rank: STEPS_RANK,
    };
  });
  return {
    title: `Replay · ${sanitize(screen.name)}`,
    body: fitBody([...header.blocks, ...stepBlocks], context.height),
    hints:
      replayDialogHints(screen) ??
      (view.status === 'running'
        ? [{ key: 'c', label: 'cancel' }]
        : [{ key: 'esc', label: 'back' }]),
  };
}
