import type { AppState, Screen } from '../domain/app-state.ts';
import type { ScreenOf } from '../domain/screen-update.ts';
import { MIN_COLUMNS, MIN_ROWS } from '../domain/viewport.ts';
import { createStyle } from './ansi.ts';
import { box, center, padEnd } from './layout.ts';
import { renderCertificatesScreen } from './screens/certificates-screen.ts';
import { renderEditorScreen } from './screens/editor-screen.ts';
import { renderLibraryScreen } from './screens/library-screen.ts';
import { renderMainMenuScreen } from './screens/main-menu-screen.ts';
import { renderChangesScreen } from './screens/changes-screen.ts';
import { renderMcpScreen } from './screens/mcp-screen.ts';
import { renderNewRecordingScreen } from './screens/new-recording-screen.ts';
import { renderRecordingScreen } from './screens/recording-screen.ts';
import { renderReplayScreen } from './screens/replay-screen.ts';
import { renderRunInputsScreen } from './screens/run-inputs-screen.ts';
import { renderSetupScreen } from './screens/setup-screen.ts';
import { renderTimelineScreen } from './screens/timeline-screen.ts';
import {
  BORDER_COLUMNS,
  type RenderContext,
  type ScreenView,
} from './screen-view.ts';
import { renderStatusBar } from './status-bar.ts';

/** Structurally the terminal port's size; render never imports a port. */
export interface FrameSize {
  readonly columns: number;
  readonly rows: number;
}

/** Border (2 columns, 2 rows) and the status bar row. */
const CHROME_ROWS = 3;

type ScreenRenderer<K extends Screen['kind']> = (
  screen: ScreenOf<K>,
  context: RenderContext,
) => ScreenView;

/** One renderer per screen kind; a table keeps adding a screen to one line. */
const RENDERERS: { readonly [K in Screen['kind']]: ScreenRenderer<K> } = {
  setup: renderSetupScreen,
  'main-menu': renderMainMenuScreen,
  'new-recording': renderNewRecordingScreen,
  recording: renderRecordingScreen,
  library: renderLibraryScreen,
  certificates: renderCertificatesScreen,
  mcp: renderMcpScreen,
  changes: renderChangesScreen,
  timeline: renderTimelineScreen,
  editor: renderEditorScreen,
  'run-inputs': renderRunInputsScreen,
  replay: renderReplayScreen,
};

function renderScreen(screen: Screen, context: RenderContext): ScreenView {
  // The table pairs each kind with its renderer; TypeScript cannot correlate
  // the union on its own.
  const render = RENDERERS[screen.kind] as ScreenRenderer<Screen['kind']>;
  return render(screen, context);
}

function tooSmall(size: FrameSize): string[] {
  const message = `Terminal too small: need ${String(MIN_COLUMNS)}x${String(MIN_ROWS)}`;
  const middle = Math.floor(size.rows / 2);
  return Array.from({ length: size.rows }, (_, row) =>
    row === middle ? center(message, size.columns) : ' '.repeat(size.columns),
  );
}

function isTooSmall(size: FrameSize): boolean {
  return size.columns < MIN_COLUMNS || size.rows < MIN_ROWS;
}

function contextOf(
  state: AppState,
  size: FrameSize,
  hasColor: boolean,
): RenderContext {
  const style = createStyle(hasColor);
  return {
    width: size.columns - BORDER_COLUMNS,
    height: size.rows - CHROME_ROWS,
    style,
    nowMs: state.nowMs,
    linuxHint: state.linuxHint,
    isBrowserAvailable: state.isBrowserAvailable,
    detectedBrowsers: state.detectedBrowsers,
  };
}

/**
 * Whether a frame of `size` shows the certificate notice, so the app can keep
 * the notice until the user has had a chance to read it.
 */
export function isNoticeDrawn(
  state: AppState,
  size: FrameSize,
  hasColor: boolean,
): boolean {
  if (isTooSmall(size) || state.screen.kind !== 'library') return false;
  const view = renderLibraryScreen(
    state.screen,
    contextOf(state, size, hasColor),
  );
  return view.isNoticeDrawn === true;
}

/**
 * The whole frame as `size.rows` lines of exactly `size.columns` cells: a
 * pure function of state and size, so it is testable without a TTY.
 */
export function renderApp(
  state: AppState,
  size: FrameSize,
  hasColor: boolean,
): string[] {
  if (isTooSmall(size)) return tooSmall(size);
  const style = createStyle(hasColor);
  const view = renderScreen(state.screen, contextOf(state, size, hasColor));
  const framed = box({
    title: view.title,
    body: view.body,
    width: size.columns,
    height: size.rows - 1,
  });
  return [
    ...framed,
    padEnd(renderStatusBar(view.hints, size.columns, style), size.columns),
  ];
}
