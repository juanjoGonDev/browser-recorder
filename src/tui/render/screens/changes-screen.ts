import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { ChangesScreen } from '../../domain/app-state.ts';
import type { ChangeView } from '../../domain/app-views.ts';
import { clip, padEnd } from '../layout.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import { wrapText } from '../wrap-text.ts';
import { indentedErrorLines } from './wrapped-error.ts';

const TITLE = 'Changes';
const INDENT = '  ';
const INDENT_CELLS = 2;
const CLIENT_WIDTH = 12;
const SLUG_WIDTH = 14;
const TOOL_WIDTH = 8;
const COUNT_WIDTH = 10;
/** `MM-DD HH:MM` of an ISO instant: the log is read in UTC. */
const TIME_START = 5;
const TIME_END = 16;
/** The rows the notice, the error and the blank line before them may take. */
const TAIL_ROWS = 4;
const EMPTY_MESSAGE =
  'No recording has been changed yet: a change an MCP client makes, or a restore, is listed here.';

const LIST_HINTS: readonly KeyHint[] = [
  { key: '↑↓', label: 'move' },
  { key: 'enter', label: 'open' },
  { key: 'r', label: 'restore' },
  { key: 'esc', label: 'back' },
];
const DETAIL_HINTS: readonly KeyHint[] = [
  { key: 'r', label: 'restore' },
  { key: 'esc', label: 'back' },
];
const CONFIRM_HINTS: readonly KeyHint[] = [
  { key: 'y', label: 'yes' },
  { key: 'n', label: 'no' },
];

function field(text: string, width: number): string {
  return padEnd(clip(sanitize(text), width), width);
}

function rowOf(
  change: ChangeView,
  isSelected: boolean,
  context: RenderContext,
): string {
  const { style } = context;
  const cells = [
    style.muted(change.at.slice(TIME_START, TIME_END).replace('T', ' ')),
    isSelected
      ? style.bold(field(change.client, CLIENT_WIDTH))
      : field(change.client, CLIENT_WIDTH),
    field(change.slug, SLUG_WIDTH),
    field(change.tool, TOOL_WIDTH),
    padEnd(`${String(change.changed)} changed`, COUNT_WIDTH),
    sanitize(change.note),
  ].join(' ');
  const marker = isSelected ? `${style.accent('❯')} ` : '  ';
  return clip(`${INDENT}${marker}${cells}`, context.width);
}

/** The window of rows that keeps the selected one in sight. */
function listLines(
  screen: ChangesScreen,
  rows: number,
  context: RenderContext,
): string[] {
  const start = Math.max(0, screen.selected - rows + 1);
  return screen.entries
    .slice(start, start + rows)
    .map((change, index) =>
      rowOf(change, start + index === screen.selected, context),
    );
}

function wrapped(text: string, context: RenderContext): string[] {
  return wrapText(sanitize(text), context.width - INDENT_CELLS).map(
    (line) => `${INDENT}${line}`,
  );
}

function tailLines(screen: ChangesScreen, context: RenderContext): string[] {
  const change = screen.entries[screen.selected];
  const asked =
    screen.mode === 'confirm-restore' && change !== undefined
      ? wrapped(
          `Put back the version before this change in "${change.slug}"? y/n`,
          context,
        )
      : [];
  const notice =
    screen.notice === null
      ? []
      : wrapped(screen.notice, context).map((line) =>
          context.style.muted(line),
        );
  return [
    ...(asked.length > 0 ? ['', ...asked] : []),
    ...notice,
    ...indentedErrorLines(screen.error, INDENT_CELLS, context),
  ];
}

function listBody(screen: ChangesScreen, context: RenderContext): string[] {
  if (screen.entries.length === 0) {
    const message = screen.isLoading ? 'Loading…' : EMPTY_MESSAGE;
    return wrapped(message, context).map((line) => context.style.muted(line));
  }
  const rows = Math.max(1, context.height - TAIL_ROWS);
  return listLines(screen, rows, context);
}

function detailBody(
  change: ChangeView,
  room: number,
  context: RenderContext,
): string[] {
  const head = [
    `${INDENT}${context.style.bold(sanitize(change.slug))} ${context.style.muted(
      `${change.tool} by ${sanitize(change.client)}, ${change.at.slice(0, TIME_END).replace('T', ' ')}`,
    )}`,
    ...(change.note === '' ? [] : wrapped(change.note, context)),
    '',
  ];
  const space = Math.max(1, room - head.length);
  const diff = change.diff.flatMap((line) => wrapped(line, context));
  const shown =
    diff.length <= space
      ? diff
      : [
          ...diff.slice(0, space - 1),
          context.style.muted(
            `${INDENT}and ${String(diff.length - space + 1)} more`,
          ),
        ];
  return [...head, ...shown];
}

function hintsOf(screen: ChangesScreen): readonly KeyHint[] {
  if (screen.mode === 'confirm-restore') return CONFIRM_HINTS;
  return screen.mode === 'detail' ? DETAIL_HINTS : LIST_HINTS;
}

export function renderChangesScreen(
  screen: ChangesScreen,
  context: RenderContext,
): ScreenView {
  const tail = tailLines(screen, context);
  const change = screen.entries[screen.selected];
  const body =
    screen.mode !== 'list' && change !== undefined
      ? detailBody(change, context.height - tail.length, context)
      : listBody(screen, context);
  return { title: TITLE, body: [...body, ...tail], hints: hintsOf(screen) };
}
