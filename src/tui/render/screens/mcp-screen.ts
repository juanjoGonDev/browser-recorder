import { sanitize } from '../../../shared/domain/terminal-text.ts';
import type { McpScreen } from '../../domain/app-state.ts';
import type { McpActivityView, McpClientView } from '../../domain/app-views.ts';
import { cellWidth, clip, padEnd } from '../layout.ts';
import type { RenderContext, ScreenView } from '../screen-view.ts';
import type { KeyHint } from '../status-bar.ts';
import { wrapText } from '../wrap-text.ts';
import { indentedErrorLines } from './wrapped-error.ts';

const TITLE = 'MCP clients';
const INDENT = '  ';
const INDENT_CELLS = 2;
const NAME_WIDTH = 24;
const STATUS_WIDTH = 8;
const READ_WIDTH = 8;
const REPLAY_WIDTH = 10;
const CLIENT_WIDTH = 16;
const TOOL_WIDTH = 18;
const OUTCOME_WIDTH = 6;
/** `HH:MM:SS` of an ISO instant; the log is read in UTC. */
const TIME_START = 11;
const TIME_END = 19;
/** `YYYY-MM-DD HH:MM` of an ISO instant. */
const SEEN_END = 16;
/** Blank line plus header, before each of the two lists. */
const SECTION_ROWS = 2;
const EMPTY_MESSAGE =
  'No MCP client has connected yet: press c for the connect instructions.';

const BROWSE_HINTS: readonly KeyHint[] = [
  { key: '↑↓', label: 'move' },
  { key: 'r', label: 'read' },
  { key: 'p', label: 'replay' },
  { key: 'x', label: 'revoke' },
  { key: 'f', label: 'forget' },
  { key: 'c', label: 'connect' },
  { key: 'esc', label: 'back' },
];
const CONFIRM_HINTS: readonly KeyHint[] = [
  { key: 'y', label: 'forget' },
  { key: 'n', label: 'keep' },
];
const CONNECT_HINTS: readonly KeyHint[] = [{ key: 'esc', label: 'back' }];

function onOff(label: string, isOn: boolean): string {
  return `${label} ${isOn ? 'on' : 'off'}`;
}

function clientLine(
  client: McpClientView,
  isSelected: boolean,
  context: RenderContext,
): string {
  const { style } = context;
  const name = padEnd(clip(sanitize(client.name), NAME_WIDTH), NAME_WIDTH);
  const cells = [
    isSelected ? style.bold(name) : name,
    padEnd(client.status, STATUS_WIDTH),
    padEnd(onOff('read', client.grants.read), READ_WIDTH),
    padEnd(onOff('replay', client.grants.replay), REPLAY_WIDTH),
    style.muted(
      `seen ${client.lastSeenAt.slice(0, SEEN_END).replace('T', ' ')}`,
    ),
  ].join(' ');
  const marker = isSelected ? `${style.accent('❯')} ` : '  ';
  return clip(`${INDENT}${marker}${cells}`, context.width);
}

function activityLine(entry: McpActivityView, context: RenderContext): string {
  const outcome = padEnd(entry.outcome, OUTCOME_WIDTH);
  const cells = [
    entry.at.slice(TIME_START, TIME_END),
    padEnd(clip(sanitize(entry.client), CLIENT_WIDTH), CLIENT_WIDTH),
    padEnd(clip(sanitize(entry.tool), TOOL_WIDTH), TOOL_WIDTH),
    entry.outcome === 'ok' ? outcome : context.style.warning(outcome),
    sanitize(entry.summary ?? ''),
  ].join(' ');
  return clip(`${INDENT}${cells}`, context.width);
}

/** The window of clients that keeps the selected one in sight. */
function clientLines(
  screen: McpScreen,
  rows: number,
  context: RenderContext,
): string[] {
  const { clients } = screen.view;
  const start = Math.max(0, screen.selected - rows + 1);
  return clients
    .slice(start, start + rows)
    .map((client, index) =>
      clientLine(client, start + index === screen.selected, context),
    );
}

function wrapped(text: string, context: RenderContext): string[] {
  return wrapText(text, context.width - INDENT_CELLS).map(
    (line) => `${INDENT}${line}`,
  );
}

function emptyLines(screen: McpScreen, context: RenderContext): string[] {
  const message = screen.isLoading ? 'Loading…' : EMPTY_MESSAGE;
  return wrapped(message, context).map((line) => context.style.muted(line));
}

function promptLines(screen: McpScreen, context: RenderContext): string[] {
  if (screen.mode !== 'confirm-forget') return [];
  const client = screen.view.clients[screen.selected];
  if (client === undefined) return [];
  const question = `Forget "${sanitize(client.name)}"? Its next connection is pending again. y/n`;
  return ['', ...wrapped(question, context)];
}

function header(text: string, context: RenderContext): string[] {
  return ['', `${INDENT}${context.style.muted(text)}`];
}

/** Clients first, then as much of the newest activity as the room allows. */
function browseBody(screen: McpScreen, context: RenderContext): string[] {
  const tail = [
    ...promptLines(screen, context),
    ...indentedErrorLines(screen.error, INDENT_CELLS, context),
  ];
  const { clients, activity } = screen.view;
  const room = Math.max(1, context.height - 2 * SECTION_ROWS - tail.length);
  const wanted = Math.min(activity.length, Math.floor(room / 2));
  const clientRows = Math.max(1, Math.min(clients.length, room - wanted));
  const listed =
    clients.length === 0
      ? emptyLines(screen, context).slice(0, room)
      : clientLines(screen, clientRows, context);
  const activityRows = Math.max(0, room - listed.length);
  const recent = activity.slice(Math.max(0, activity.length - activityRows));
  return [
    ...header('Clients', context),
    ...listed,
    ...header('Recent activity', context),
    ...recent.map((entry) => activityLine(entry, context)),
    ...tail,
  ];
}

/** Cut by cells, not words: a path must come out exactly as it is. */
function chunked(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const character of Array.from(sanitize(text))) {
    if (line !== '' && cellWidth(line + character) > width) {
      lines.push(line);
      line = '';
    }
    line += character;
  }
  return line === '' ? lines : [...lines, line];
}

function verbatim(text: string, context: RenderContext): string[] {
  return text
    .split('\n')
    .flatMap((line) => chunked(line, context.width - INDENT_CELLS))
    .map((line) => `${INDENT}${line}`);
}

function connectBody(screen: McpScreen, context: RenderContext): string[] {
  const { connect } = screen.view;
  const note =
    'Both run this installation: moving or reinstalling it changes the paths.';
  return [
    ...header('Claude Code, in a terminal:', context),
    ...verbatim(connect.claudeCode, context),
    ...header('Other clients, in their MCP settings:', context),
    ...verbatim(connect.json, context),
    '',
    ...wrapped(note, context).map((line) => context.style.muted(line)),
    ...indentedErrorLines(screen.error, INDENT_CELLS, context),
  ];
}

function hintsOf(screen: McpScreen): readonly KeyHint[] {
  if (screen.mode === 'connect') return CONNECT_HINTS;
  return screen.mode === 'confirm-forget' ? CONFIRM_HINTS : BROWSE_HINTS;
}

export function renderMcpScreen(
  screen: McpScreen,
  context: RenderContext,
): ScreenView {
  return {
    title: TITLE,
    body:
      screen.mode === 'connect'
        ? connectBody(screen, context)
        : browseBody(screen, context),
    hints: hintsOf(screen),
  };
}
