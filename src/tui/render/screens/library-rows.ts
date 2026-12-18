import type {
  LibraryCertificateView,
  LibraryEntryView,
} from '../../domain/app-views.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import { describeBrowser } from '../browser-summary.ts';
import {
  rowCertificateParts,
  type RowCertificateParts,
} from '../certificate-status-label.ts';
import { fitDistinct } from '../fit-label.ts';
import { formatCreated, formatDuration } from '../format.ts';
import { cellWidth, clip, padEnd } from '../layout.ts';
import type { RenderContext } from '../screen-view.ts';

const MARKER_WIDTH = 2;
const CREATED_WIDTH = 16;
const DURATION_WIDTH = 8;
const STEPS_WIDTH = 5;
const BROWSER_WIDTH = 16;
/** Wide enough for "certificate status unknown"; wider cells need more room. */
const CERTIFICATE_WIDTH = 28;
/** The name keeps this much before the certificate cell may grow. */
const COMFORTABLE_NAME_WIDTH = 24;
/** Below this the label gives its status word up for the short one. */
const MIN_LABEL_WIDTH = 8;
const MARKER_CELLS = 2;
const MARKER_ONLY_WIDTH = 1;
/** Below this the certificate column gives way to the name. */
const MIN_NAME_WIDTH = 10;
/** The browser column goes before the date column does. */
const MIN_WIDTH_FOR_BROWSER = 72;
/** Below this the date column goes first, so names keep room. */
const MIN_WIDTH_FOR_CREATED = 60;

export interface Columns {
  readonly name: number;
  readonly hasCreated: boolean;
  readonly hasBrowser: boolean;
  readonly hasCertificate: boolean;
  /** The full column, or just its marker when the terminal is narrow. */
  readonly certificate: number;
}

function layoutFor(width: number, certificate: number): Columns {
  const taken = certificate === 0 ? 0 : certificate + 1;
  const hasCreated = width >= MIN_WIDTH_FOR_CREATED + taken;
  const hasBrowser = width >= MIN_WIDTH_FOR_BROWSER + taken;
  const fixed =
    MARKER_WIDTH +
    DURATION_WIDTH +
    STEPS_WIDTH +
    2 +
    taken +
    (hasCreated ? CREATED_WIDTH + 1 : 0) +
    (hasBrowser ? BROWSER_WIDTH + 1 : 0);
  return {
    name: Math.max(1, width - fixed),
    hasCreated,
    hasBrowser,
    hasCertificate: certificate > 0,
    certificate,
  };
}

/**
 * The certificate column only exists while some recording has one. It pushes
 * the date and browser columns out at a wider terminal, shrinks to its marker
 * before the name falls under a readable width, and grows up to `wanted` cells
 * (the longest certificate text) while the name keeps a comfortable width.
 */
export function planColumns(width: number, wanted: number): Columns {
  if (wanted <= 0) return layoutFor(width, 0);
  const full = layoutFor(width, CERTIFICATE_WIDTH);
  if (full.name < MIN_NAME_WIDTH) return layoutFor(width, MARKER_ONLY_WIDTH);
  const room = Math.max(0, full.name - COMFORTABLE_NAME_WIDTH);
  const growth = Math.min(room, Math.max(0, wanted - CERTIFICATE_WIDTH));
  return {
    ...full,
    name: full.name - growth,
    certificate: CERTIFICATE_WIDTH + growth,
  };
}

/**
 * The cell cut to `width` keeping the marker, the status word and both ends of
 * the label, because a cut at the end alone made different certificates equal.
 */
export function fitCertificate(
  parts: RowCertificateParts,
  width: number,
): string {
  const full = `${parts.marker} ${parts.label}${parts.suffix}`;
  if (cellWidth(full) <= width) return full;
  const room = width - MARKER_CELLS - cellWidth(parts.suffix);
  const suffix = room < MIN_LABEL_WIDTH ? parts.shortSuffix : parts.suffix;
  const labelRoom = width - MARKER_CELLS - cellWidth(suffix);
  if (labelRoom < 2) return clip(full, width);
  return `${parts.marker} ${fitDistinct(parts.label, labelRoom)}${suffix}`;
}

/** The widest certificate text of the entries; 0 when none has a certificate. */
export function wantedCertificateWidth(
  entries: readonly LibraryEntryView[],
): number {
  return entries.reduce((widest, entry) => {
    if (entry.kind !== 'valid' || entry.certificate === undefined) {
      return widest;
    }
    const parts = rowCertificateParts(entry.certificate);
    const text = sanitize(`${parts.marker} ${parts.label}${parts.suffix}`);
    return Math.max(widest, cellWidth(text));
  }, 0);
}

interface RowText {
  readonly name: string;
  readonly created: string;
  readonly browser: string;
  readonly certificate: string;
  readonly duration: string;
  readonly steps: string;
}

function certificateText(
  certificate: LibraryCertificateView,
  plan: Columns,
): string {
  const parts = rowCertificateParts(certificate);
  const safe = { ...parts, label: sanitize(parts.label) };
  if (plan.certificate <= MARKER_ONLY_WIDTH) {
    return `${safe.marker} ${safe.label}${safe.suffix}`;
  }
  return fitCertificate(safe, plan.certificate);
}

function certificateCell(text: string, plan: Columns): string {
  if (plan.certificate > MARKER_ONLY_WIDTH) {
    return padEnd(text, plan.certificate);
  }
  return Array.from(text)[0] ?? ' ';
}

function cells(text: RowText, plan: Columns): string {
  return [
    padEnd(text.name, plan.name),
    ...(plan.hasCreated ? [padEnd(text.created, CREATED_WIDTH)] : []),
    ...(plan.hasBrowser ? [padEnd(text.browser, BROWSER_WIDTH)] : []),
    ...(plan.hasCertificate ? [certificateCell(text.certificate, plan)] : []),
    text.duration.padStart(DURATION_WIDTH),
    text.steps.padStart(STEPS_WIDTH),
  ].join(' ');
}

export interface RowView {
  readonly context: RenderContext;
  readonly plan: Columns;
}

export function entryRow(
  entry: LibraryEntryView,
  isSelected: boolean,
  view: RowView,
): string {
  const { style, width } = view.context;
  const { plan } = view;
  const marker = isSelected ? '❯ ' : '  ';
  const text =
    entry.kind === 'valid'
      ? cells(
          {
            name: sanitize(entry.name),
            created: formatCreated(entry.createdAt),
            browser:
              entry.browser === undefined
                ? ''
                : sanitize(describeBrowser(entry.browser)),
            certificate:
              entry.certificate === undefined
                ? ''
                : certificateText(entry.certificate, plan),
            duration: formatDuration(entry.durationMs),
            steps: String(entry.stepCount),
          },
          plan,
        )
      : style.danger(
          padEnd(
            `✖ ${entry.slug} — ${sanitize(entry.reason)}`,
            width - MARKER_WIDTH,
          ),
        );
  const line = padEnd(marker + text, width);
  return isSelected ? style.inverse(line) : line;
}

export function columnHeader(plan: Columns, context: RenderContext): string {
  const text = cells(
    {
      name: 'Name',
      created: 'Created',
      browser: 'Browser',
      certificate: 'Certificate',
      duration: 'Duration',
      steps: 'Steps',
    },
    plan,
  );
  return context.style.muted(
    padEnd(`  ${text}`.slice(0, context.width), context.width),
  );
}
