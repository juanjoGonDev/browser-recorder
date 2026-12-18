import type { Style } from './ansi.ts';
import type { KeyHint } from './status-bar.ts';

/** The columns the frame's border takes from the terminal's width. */
export const BORDER_COLUMNS = 4;

/** What a screen renderer may know about the terminal besides its own state. */
export interface RenderContext {
  /** Cells available inside the frame border. */
  readonly width: number;
  /** Rows available inside the frame border. */
  readonly height: number;
  readonly style: Style;
  readonly nowMs: number;
  readonly linuxHint: string | null;
  /** False after a failed install: recording and replay are disabled. */
  readonly isBrowserAvailable: boolean;
  /** Labels of the browsers found on this machine. */
  readonly detectedBrowsers: readonly string[];
}

/** A screen's contribution to a frame: the box content and its key hints. */
export interface ScreenView {
  readonly title: string;
  readonly body: readonly string[];
  readonly hints: readonly KeyHint[];
  /** True when the body shows the certificate notice; Library only. */
  readonly isNoticeDrawn?: boolean;
}

/** Rows a list may use: the body minus the two header rows of a list screen. */
export const LIST_HEADER_ROWS = 2;

export function listRowsOf(context: RenderContext): number {
  return Math.max(1, context.height - LIST_HEADER_ROWS);
}

export function rule(context: RenderContext): string {
  return context.style.muted('─'.repeat(context.width));
}
