import type { AppAction } from './app-action.ts';
import type { AppState } from './app-state.ts';

/** The notice the Library holds while no frame has drawn it. */
function undrawnNotice(state: AppState): string | null {
  const { screen } = state;
  if (screen.kind !== 'library' || screen.isNoticeDrawn === true) return null;
  return screen.certificateNotice;
}

function isEnteringLibrary(previous: AppState, action: AppAction): boolean {
  return previous.screen.kind !== 'library' || action.type === 'navigate';
}

/** A Library screen that was built fresh shows the held notice, undrawn. */
function seedLibrary(next: AppState, held: string): AppState {
  const { screen } = next;
  if (screen.kind !== 'library' || screen.certificateNotice !== null) {
    return { ...next, pendingCertificateNotice: null };
  }
  return {
    ...next,
    screen: { ...screen, certificateNotice: held, isNoticeDrawn: false },
    pendingCertificateNotice: null,
  };
}

/**
 * A notice that no frame has drawn must outlive the Library screen: leaving
 * the Library parks it in the app state, and the next Library screen shows it.
 */
export function carryNotice(
  previous: AppState,
  next: AppState,
  action: AppAction,
): AppState {
  if (next === previous) return next;
  const held = undrawnNotice(previous) ?? previous.pendingCertificateNotice;
  if (held === null || held === undefined) return next;
  if (next.screen.kind !== 'library') {
    return { ...next, pendingCertificateNotice: held };
  }
  return isEnteringLibrary(previous, action) ? seedLibrary(next, held) : next;
}
