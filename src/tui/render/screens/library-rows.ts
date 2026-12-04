import type { LibraryEntryView } from '../../domain/app-views.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import { describeBrowser } from '../browser-summary.ts';
import { describeRowCertificate } from '../certificate-status-label.ts';
import { formatCreated, formatDuration } from '../format.ts';
import { padEnd } from '../layout.ts';
import type { RenderContext } from '../screen-view.ts';

const MARKER_WIDTH = 2;
const CREATED_WIDTH = 16;
const DURATION_WIDTH = 8;
const STEPS_WIDTH = 5;
const BROWSER_WIDTH = 16;
/** Wide enough for "certificate status unknown". */
const CERTIFICATE_WIDTH = 28;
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
 * the date and browser columns out at a wider terminal and shrinks to its
 * marker before the name falls under a readable width.
 */
export function planColumns(width: number, hasCertificate: boolean): Columns {
  if (!hasCertificate) return layoutFor(width, 0);
  const full = layoutFor(width, CERTIFICATE_WIDTH);
  return full.name >= MIN_NAME_WIDTH
    ? full
    : layoutFor(width, MARKER_ONLY_WIDTH);
}

interface RowText {
  readonly name: string;
  readonly created: string;
  readonly browser: string;
  readonly certificate: string;
  readonly duration: string;
  readonly steps: string;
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
                : sanitize(describeRowCertificate(entry.certificate)),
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
