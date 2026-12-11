import { stripPathParameters } from './strip-path-parameters.ts';

export type NavigationType =
  | 'navigate'
  | 'reload'
  | 'back_forward'
  | 'push'
  | 'replace'
  | 'traverse'
  | 'unknown';

export interface NavigationInput {
  readonly navigationType: NavigationType;
  readonly url: string;
  /** Position in the history entries list, `null` when unknown. */
  readonly entryIndex: number | null;
  readonly nowMs: number;
  /** The page asked for this navigation itself: link, form, script, self-reload. */
  readonly isPageInitiated: boolean;
}

/** What the session already knows about the page before this navigation. */
export interface NavigationHistory {
  /** Last user action on any page, `null` before the first one. */
  readonly lastActionAtMs: number | null;
  /** Last user action on this same page, `null` before the first one. */
  readonly lastPageActionAtMs: number | null;
  /** Previous navigation of this same page. */
  readonly lastNavigationAtMs: number | null;
  readonly currentUrl: string | null;
  readonly previousEntryIndex: number | null;
}

export type NavigationStep =
  | { readonly kind: 'goto' | 'wait-for-url'; readonly url: string }
  | { readonly kind: 'reload' | 'go-back' | 'go-forward' };

/** A navigation this soon after an action was caused by the action. */
const ACTION_WINDOW_MS = 1000;
/** A navigation this soon after another one on the same page is a redirect. */
const REDIRECT_WINDOW_MS = 1500;

export function isActionRecent(
  lastActionAtMs: number | null,
  nowMs: number,
): boolean {
  return lastActionAtMs !== null && nowMs - lastActionAtMs < ACTION_WINDOW_MS;
}

export function classifyPageOpenCause(
  lastActionAtMs: number | null,
  nowMs: number,
): 'action' | 'user' {
  return isActionRecent(lastActionAtMs, nowMs) ? 'action' : 'user';
}

/**
 * The user did something on this page since its previous navigation. An action
 * in another tab says nothing about why this page navigated.
 */
function hasActedSince(history: NavigationHistory): boolean {
  const { lastNavigationAtMs, lastPageActionAtMs } = history;
  if (lastPageActionAtMs === null) return false;
  return lastNavigationAtMs === null || lastPageActionAtMs > lastNavigationAtMs;
}

/**
 * Unlike the page-initiated rule, the time-window redirect rule stays
 * session-wide: with no page signal, an action in any tab may be what the
 * navigation answers, so only a quiet session makes it a redirect.
 */
function isRedirect(history: NavigationHistory, nowMs: number): boolean {
  const { lastNavigationAtMs, lastActionAtMs } = history;
  if (lastNavigationAtMs === null) return false;
  const hasActed =
    lastActionAtMs !== null && lastActionAtMs > lastNavigationAtMs;
  return nowMs - lastNavigationAtMs < REDIRECT_WINDOW_MS && !hasActed;
}

function historySteps(
  input: NavigationInput,
  history: NavigationHistory,
): readonly NavigationStep[] {
  const { entryIndex } = input;
  const { previousEntryIndex } = history;
  const delta =
    entryIndex === null || previousEntryIndex === null
      ? 0
      : entryIndex - previousEntryIndex;
  if (delta === 0) return [{ kind: 'goto', url: input.url }];
  const kind = delta < 0 ? 'go-back' : 'go-forward';
  return Array.from({ length: Math.abs(delta) }, () => ({ kind }));
}

function documentSteps(
  input: NavigationInput,
  history: NavigationHistory,
): readonly NavigationStep[] {
  const isCaused =
    isActionRecent(history.lastActionAtMs, input.nowMs) ||
    isRedirect(history, input.nowMs);
  if (isCaused) return [{ kind: 'wait-for-url', url: input.url }];
  const isSameDocument =
    input.navigationType === 'push' || input.navigationType === 'replace';
  if (isSameDocument && input.url === history.currentUrl) return [];
  return [{ kind: 'goto', url: input.url }];
}

/**
 * The page started this navigation itself: a different URL is a hop to wait
 * for at any delay; the same URL (a reload) only matters when the user acted
 * on that page since its previous navigation, because only then did the action cause it.
 */
function pageInitiatedSteps(
  input: NavigationInput,
  history: NavigationHistory,
): readonly NavigationStep[] {
  const isSameUrl =
    input.navigationType === 'reload' || input.url === history.currentUrl;
  if (isSameUrl && !hasActedSince(history)) return [];
  return [{ kind: 'wait-for-url', url: input.url }];
}

function isPageInitiatedDocument(input: NavigationInput): boolean {
  const isDocument =
    input.navigationType === 'navigate' || input.navigationType === 'reload';
  return input.isPageInitiated && isDocument;
}

function classifySteps(
  input: NavigationInput,
  history: NavigationHistory,
): readonly NavigationStep[] {
  const isHistoryMove =
    input.navigationType === 'back_forward' ||
    input.navigationType === 'traverse';
  if (isHistoryMove) return historySteps(input, history);
  if (isPageInitiatedDocument(input)) return pageInitiatedSteps(input, history);
  if (input.navigationType === 'reload') return [{ kind: 'reload' }];
  return documentSteps(input, history);
}

/**
 * The replay steps one main-frame navigation stands for. An empty list means
 * the navigation carries no information of its own and is dropped. A waited
 * URL loses its per-session path parameters; a goto keeps the exact address.
 */
export function classifyNavigation(
  input: NavigationInput,
  history: NavigationHistory,
): readonly NavigationStep[] {
  return classifySteps(input, history).map((step) =>
    step.kind === 'wait-for-url'
      ? { kind: step.kind, url: stripPathParameters(step.url) }
      : step,
  );
}
