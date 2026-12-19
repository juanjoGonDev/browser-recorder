import type { AppAction } from './app-action.ts';
import type { AppState } from './app-state.ts';

/** One pure handler per action type, so a new action cannot be forgotten. */
export type ReducerHandlers = {
  readonly [K in AppAction['type']]: (
    state: AppState,
    action: Extract<AppAction, { type: K }>,
  ) => AppState;
};
