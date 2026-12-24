import type { ResultRecord } from '../../shared/domain/result-record.ts';
import { MAX_RESULTS } from '../../shared/domain/result-step.ts';
import type {
  BlockMarker,
  EvidenceMarker,
  NavigationMarker,
  RequestMarker,
  RunMarker,
} from './run-markers.ts';

export type NavigationEntry = Omit<NavigationMarker, 'kind'>;
export type RequestEntry = Omit<RequestMarker, 'kind'>;
export type BlockObservation = Omit<BlockMarker, 'kind'>;
export type EvidenceEntry = Omit<EvidenceMarker, 'kind'>;

export interface CappedList<T> {
  readonly entries: readonly T[];
  /** Entries seen after the cap was reached. */
  readonly droppedCount: number;
}

/** What the script saw besides its steps: the facts a run log records. */
export interface RunObservations {
  /** The first block only: later markers are consequences of it. */
  readonly block: BlockObservation | null;
  readonly navigations: CappedList<NavigationEntry>;
  readonly requests: CappedList<RequestEntry>;
  readonly evidence: readonly EvidenceEntry[];
  /** As reported: the run log checks them against the recording. */
  readonly results: readonly ResultRecord[];
}

export const MAX_NAVIGATIONS = 200;
export const MAX_REQUESTS = 100;
// The script captures at most eight tabs; the parent never trusts that.
export const MAX_EVIDENCE_ENTRIES = 8;
const MAX_RESULT_ENTRIES = MAX_RESULTS * 2;

export function createObservations(): RunObservations {
  return {
    block: null,
    navigations: { entries: [], droppedCount: 0 },
    requests: { entries: [], droppedCount: 0 },
    evidence: [],
    results: [],
  };
}

function withoutKind<T extends { readonly kind: string }>(
  marker: T,
): Omit<T, 'kind'> {
  const entries = Object.entries(marker).filter(([key]) => key !== 'kind');
  return Object.fromEntries(entries) as Omit<T, 'kind'>;
}

function appendCapped<T>(
  list: CappedList<T>,
  entry: T,
  cap: number,
): CappedList<T> {
  if (list.entries.length >= cap) {
    return { ...list, droppedCount: list.droppedCount + 1 };
  }
  return { ...list, entries: [...list.entries, entry] };
}

/** Folds one run marker into the observations; pure, like the rest of the fold. */
export function observe<T extends RunObservations>(
  state: T,
  marker: RunMarker,
): T {
  switch (marker.kind) {
    case 'navigation':
      return {
        ...state,
        navigations: appendCapped(
          state.navigations,
          withoutKind(marker),
          MAX_NAVIGATIONS,
        ),
      };
    case 'request':
      return {
        ...state,
        requests: appendCapped(
          state.requests,
          withoutKind(marker),
          MAX_REQUESTS,
        ),
      };
    case 'block':
      return { ...state, block: state.block ?? withoutKind(marker) };
    case 'result':
      return state.results.length >= MAX_RESULT_ENTRIES
        ? state
        : { ...state, results: [...state.results, marker.result] };
    case 'evidence':
      return state.evidence.length >= MAX_EVIDENCE_ENTRIES
        ? state
        : { ...state, evidence: [...state.evidence, withoutKind(marker)] };
  }
}
