import { cellWidth, clip, takeEnd } from './layout.ts';

const DUPLICATE_SUFFIX = /^(.*?)( \(\d+\))$/u;

/**
 * Cuts a label to `width` cells. A duplicate marker such as " (2)" is what
 * tells two similar labels apart, so the base is cut and the marker stays.
 */
export function fitLabel(label: string, width: number): string {
  if (cellWidth(label) <= width) return label;
  const match = DUPLICATE_SUFFIX.exec(label);
  const base = match?.[1] ?? label;
  const suffix = match?.[2] ?? '';
  const room = width - cellWidth(suffix);
  return room < 2 ? clip(label, width) : clip(base, room) + suffix;
}

const ELLIPSIS = '…';
/** Narrowest cut that still shows a start, the ellipsis and an end. */
const MIN_MIDDLE_CUT = 3;

/** A label cut in the middle, so both its start and its end stay readable. */
export function fitMiddle(label: string, width: number): string {
  if (cellWidth(label) <= width) return label;
  if (width < 3) return clip(label, width);
  const headCells = Math.ceil((width - 1) / 2);
  const head = clip(label, headCells + 1).replace(/…$/u, '');
  return `${head}${ELLIPSIS}${takeEnd(label, width - 1 - cellWidth(head))}`;
}

/**
 * Cuts a label to `width` cells keeping what tells it apart from the others:
 * both ends of the label, and the duplicate marker when it has one. The marker
 * is only a counter, so the label before it is cut in the middle, where two
 * labels that differ at their end still show that end.
 */
export function fitDistinct(label: string, width: number): string {
  if (cellWidth(label) <= width) return label;
  const match = DUPLICATE_SUFFIX.exec(label);
  if (match === null) return fitMiddle(label, width);
  const suffix = match[2] ?? '';
  const room = width - cellWidth(suffix);
  return room < MIN_MIDDLE_CUT
    ? clip(label, width)
    : fitMiddle(match[1] ?? label, room) + suffix;
}
