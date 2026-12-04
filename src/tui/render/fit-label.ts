import { cellWidth, clip } from './layout.ts';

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
