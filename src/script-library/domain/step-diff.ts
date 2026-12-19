import { describeStep } from '../../shared/domain/describe-step.ts';
import type { RecordingEvent } from '../../shared/domain/recording-event.ts';

export const MAX_DIFF_LINES = 200;

export interface StepDiff {
  /** `+` added, `-` removed, `~` changed or moved; capped, never a value. */
  readonly lines: readonly string[];
  /** How many steps differ, whatever the cap shows. */
  readonly changed: number;
}

interface Flat {
  readonly step: RecordingEvent;
  readonly index: number;
  readonly parent: number | null;
  /** The step without its position hint and the steps it holds. */
  readonly shell: string;
}

const HELD = new Set(['index', 'then', 'else', 'body']);

function shellOf(step: RecordingEvent): string {
  return JSON.stringify(
    Object.fromEntries(Object.entries(step).filter(([key]) => !HELD.has(key))),
  );
}

function childrenOf(step: RecordingEvent): readonly RecordingEvent[] {
  if (step.kind === 'if') return [...step.then, ...step.else];
  return step.kind === 'repeat' ? step.body : [];
}

/** Every step in run order, with the run-order number of the one holding it. */
function flatten(events: readonly RecordingEvent[]): readonly Flat[] {
  const flat: Flat[] = [];
  const walk = (list: readonly RecordingEvent[], parent: number | null) => {
    for (const step of list) {
      const index = flat.length;
      flat.push({ step, index, parent, shell: shellOf(step) });
      walk(childrenOf(step), index);
    }
  };
  walk(events, null);
  return flat;
}

function hintOf(step: RecordingEvent): number | null {
  const { index } = step as { index?: unknown };
  return Number.isInteger(index) ? (index as number) : null;
}

/** New index to old index: by hint, then equal content, then same position. */
function pairSteps(
  before: readonly Flat[],
  after: readonly Flat[],
): ReadonlyMap<number, number> {
  const pairs = new Map<number, number>();
  const taken = new Set<number>();
  const claim = (
    isMatch: (next: Flat, old: Flat) => boolean,
    candidates: (next: Flat) => readonly Flat[],
  ): void => {
    for (const next of after) {
      if (pairs.has(next.index)) continue;
      const old = candidates(next).find(
        (found) => !taken.has(found.index) && isMatch(next, found),
      );
      if (old === undefined) continue;
      pairs.set(next.index, old.index);
      taken.add(old.index);
    }
  };
  const byHint = (next: Flat): readonly Flat[] =>
    before.filter((old) => old.index === hintOf(next.step));
  const byPosition = (next: Flat): readonly Flat[] =>
    before.filter((old) => old.index === next.index);
  const sameKind = (next: Flat, old: Flat): boolean =>
    next.step.kind === old.step.kind;
  claim(
    (next, old) => sameKind(next, old) && next.shell === old.shell,
    () => before,
  );
  claim(sameKind, byHint);
  claim(sameKind, byPosition);
  return pairs;
}

function row(sign: string, flat: Flat, note = ''): string {
  const { kind, target } = describeStep(flat.step);
  return `${sign} ${String(flat.index)} ${kind} ${target}${note}`
    .replace(/ +$/u, '')
    .replace(/ {2,}/gu, ' ');
}

function movedNote(
  next: Flat,
  old: Flat,
  pairs: ReadonlyMap<number, number>,
): string {
  const oldParentNow =
    old.parent === null
      ? null
      : ([...pairs].find(([, was]) => was === old.parent)?.[0] ?? -1);
  if (oldParentNow === next.parent) return '';
  return next.parent === null
    ? ' moved out to the top level'
    : ` moved into step ${String(next.parent)}`;
}

function pairedRow(
  next: Flat,
  old: Flat,
  pairs: ReadonlyMap<number, number>,
): string | null {
  if (next.shell !== old.shell) return row('~', next);
  const note = movedNote(next, old, pairs);
  return note === '' ? null : row('~', next, note);
}

/**
 * What differs between two step trees, as described rows: the same words as
 * `describe_recording`, so no typed value and no URL query appears.
 */
export function diffSteps(
  before: readonly RecordingEvent[],
  after: readonly RecordingEvent[],
): StepDiff {
  const oldFlat = flatten(before);
  const newFlat = flatten(after);
  const pairs = pairSteps(oldFlat, newFlat);
  const paired = new Set(pairs.values());
  const removed = oldFlat
    .filter((old) => !paired.has(old.index))
    .map((old) => row('-', old));
  const rest = newFlat.map((next) => {
    const was = pairs.get(next.index);
    if (was === undefined) return row('+', next);
    return pairedRow(next, oldFlat[was] as Flat, pairs);
  });
  const all = [...removed, ...rest.filter((line) => line !== null)];
  if (all.length <= MAX_DIFF_LINES) return { lines: all, changed: all.length };
  const more = all.length - MAX_DIFF_LINES;
  const lines = [...all.slice(0, MAX_DIFF_LINES), `and ${String(more)} more`];
  return { lines, changed: all.length };
}
