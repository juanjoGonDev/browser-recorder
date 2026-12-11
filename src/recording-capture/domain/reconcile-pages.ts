import type {
  PageId,
  RecordingEvent,
} from '../../shared/domain/recording-event.ts';

/** What one page looks like at one moment. */
export interface PageState {
  /** `null` when the page never reported a URL. */
  readonly url: string | null;
  readonly isOpen: boolean;
  readonly openerPageId: PageId | null;
  /** Replay must use the recorded action for an action-opened popup. */
  readonly cause?: 'action' | 'user';
  readonly openingUrl?: string | null;
  readonly actionOpenedUrl?: string | null;
}

export type PageStates = ReadonlyMap<PageId, PageState>;

const BLANK_URL = 'about:blank';

export function isBlank(url: string | null): boolean {
  return url === null || url === BLANK_URL;
}

function hasNavigated(recordedUrl: string | null, currentUrl: string): boolean {
  if (currentUrl === recordedUrl) return false;
  return !(recordedUrl === null && isBlank(currentUrl));
}

function openingEvents(
  pageId: PageId,
  state: PageState,
  offsetMs: number,
): RecordingEvent[] {
  const opened: RecordingEvent = {
    kind: 'page-opened',
    offsetMs,
    pageId,
    openerPageId: state.openerPageId,
    cause: state.cause ?? 'user',
    url: BLANK_URL,
  };
  if (state.url === null || isBlank(state.url)) return [opened];
  if (
    state.cause === 'action' &&
    (state.actionOpenedUrl ?? state.openingUrl) === state.url
  ) {
    return [opened];
  }
  return [opened, { kind: 'goto', offsetMs, pageId, url: state.url }];
}

function closingEvent(pageId: PageId, offsetMs: number): RecordingEvent {
  return { kind: 'page-closed', offsetMs, pageId };
}

/** A recorded page that closed, or an action popup that came and went. */
function closesOnResume(
  recorded: PageState | undefined,
  current: PageState,
): boolean {
  if (current.isOpen) return false;
  return recorded === undefined ? current.cause === 'action' : recorded.isOpen;
}

interface PageChange {
  readonly pageId: PageId;
  readonly recorded: PageState | undefined;
  readonly current: PageState;
  readonly shouldRecordSameUrlNavigation: boolean;
}

function changeEvents(change: PageChange, offsetMs: number): RecordingEvent[] {
  const { pageId, recorded, current } = change;
  if (!current.isOpen) {
    // A transient action popup opens here; the closing pass closes it.
    if (recorded !== undefined || current.cause !== 'action') return [];
    // Closed before replay uses it, so it is bound without its last navigation.
    return openingEvents(pageId, { ...current, url: null }, offsetMs);
  }
  if (recorded === undefined) return openingEvents(pageId, current, offsetMs);
  const { url } = current;
  if (
    url === null ||
    (!change.shouldRecordSameUrlNavigation && !hasNavigated(recorded.url, url))
  ) {
    return [];
  }
  return [{ kind: 'goto', offsetMs, pageId, url }];
}

export interface ReconcilePagesInput {
  readonly recorded: PageStates;
  readonly current: PageStates;
  readonly offsetMs: number;
  readonly forceGotoPageIds?: ReadonlySet<PageId>;
}

/**
 * The events that bring a timeline recorded up to `recorded` in line with the
 * pages `current`, all stamped at the resume offset. Closings come last so a
 * page is never used after it was closed.
 */
export function reconcilePages({
  recorded,
  current,
  offsetMs,
  forceGotoPageIds = new Set(),
}: ReconcilePagesInput): readonly RecordingEvent[] {
  const entries = [...current];
  const changes = entries.flatMap(([pageId, current]) =>
    changeEvents(
      {
        pageId,
        recorded: recorded.get(pageId),
        current,
        shouldRecordSameUrlNavigation: forceGotoPageIds.has(pageId),
      },
      offsetMs,
    ),
  );
  const closings = entries
    .filter(([pageId, state]) => closesOnResume(recorded.get(pageId), state))
    .map(([pageId]) => closingEvent(pageId, offsetMs));
  return [...changes, ...closings];
}
