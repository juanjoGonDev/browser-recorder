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
 * the duplicate marker when it has one, otherwise both ends.
 */
export function fitDistinct(label: string, width: number): string {
  return DUPLICATE_SUFFIX.test(label)
    ? fitLabel(label, width)
    : fitMiddle(label, width);
}
