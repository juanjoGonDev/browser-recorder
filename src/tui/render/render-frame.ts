import type { AppState } from '../domain/app-state.ts';
import { toFrameText } from './frame-text.ts';
import { isNoticeDrawn, renderApp, type FrameSize } from './render-app.ts';

export type FrameRenderer = (state: AppState, size: FrameSize) => string;

/** The terminal bytes for one frame; `hasColor` comes from `isColorEnabled`. */
export function createFrameRenderer(hasColor: boolean): FrameRenderer {
  return (state, size) => toFrameText(renderApp(state, size, hasColor));
}

/** Whether a frame of that state and size shows the certificate notice. */
export function createNoticeProbe(
  hasColor: boolean,
): (state: AppState, size: FrameSize) => boolean {
  return (state, size) => isNoticeDrawn(state, size, hasColor);
}
