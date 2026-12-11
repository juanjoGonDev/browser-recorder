import type { CertificatePicker } from '../../domain/certificate-picker.ts';
import type { CertificateView } from '../../domain/app-views.ts';
import {
  NO_CERTIFICATE_LABEL,
  chosenCertificate,
} from '../../domain/certificate-picker.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import { describeCertificateStatus } from '../certificate-status-label.ts';
import { REQUIRED, type BodyBlock } from '../fit-body.ts';
import { fitLabel } from '../fit-label.ts';
import { cellWidth } from '../layout.ts';
import { renderField } from '../field-view.ts';
import type { RenderContext } from '../screen-view.ts';
import {
  NOTE_RANK,
  PICKER_TITLE_WIDTH,
  UNFOCUSED_RANK,
} from './picker-layout.ts';

const MIN_LABEL_WIDTH = 10;
const TITLE_WIDTH = PICKER_TITLE_WIDTH;
const INDENT = 2;
/** The two arrows, their spaces and the space before the position. */
const ARROWS_AND_SPACES_WIDTH = 5;
const ORIGINS_PLACEHOLDER = 'https://example.test';

export type PickerFocus = 'certificate' | 'origins' | null;

/** Room left for the label once the title, arrows, status and position fit. */
function labelRoom(
  context: RenderContext,
  fixed: { readonly suffix: string; readonly position: string },
): number {
  return (
    context.width -
    INDENT -
    TITLE_WIDTH -
    ARROWS_AND_SPACES_WIDTH -
    cellWidth(fixed.suffix) -
    cellWidth(fixed.position)
  );
}

/**
 * What follows the label, from the most to the least informative: the full
 * status, the status without its day count, a one-cell mark, nothing.
 */
function suffixesOf(chosen: CertificateView): string[] {
  const full = describeCertificateStatus(chosen.status, chosen.daysLeft);
  const short = full.replace(/ \(.*\)$/u, '');
  const mark = chosen.status === 'valid' ? '✓' : '!';
  return [` (${full})`, ` (${short})`, ` ${mark}`, ''];
}

function choiceText(
  picker: CertificatePicker,
  position: string,
  context: RenderContext,
): string {
  const chosen = chosenCertificate(picker);
  if (chosen === null) return NO_CERTIFICATE_LABEL;
  const label = sanitize(chosen.label);
  const wanted = Math.min(MIN_LABEL_WIDTH, cellWidth(label));
  const suffixes = suffixesOf(chosen);
  const suffix =
    suffixes.find(
      (candidate) =>
        labelRoom(context, { suffix: candidate, position }) >= wanted,
    ) ?? '';
  const room = Math.max(1, labelRoom(context, { suffix, position }));
  return `${fitLabel(label, room)}${suffix}`;
}

function choiceLine(
  picker: CertificatePicker,
  isFocused: boolean,
  context: RenderContext,
): string {
  const { style } = context;
  const title = 'Certificate'.padEnd(TITLE_WIDTH);
  const position = `${String(picker.certificateIndex + 1)}/${String(picker.certificates.length + 1)}`;
  const text = choiceText(picker, position, context);
  const value = isFocused ? style.accent(`◂ ${text} ▸`) : text;
  const head = isFocused ? style.bold(title) : style.muted(title);
  return `${' '.repeat(INDENT)}${head}${value} ${style.muted(position)}`;
}

function originsLine(
  picker: CertificatePicker,
  isFocused: boolean,
  context: RenderContext,
): string {
  const { style } = context;
  const title = 'Origins'.padEnd(TITLE_WIDTH);
  const field = renderField(
    {
      field: picker.origins,
      width: context.width - INDENT - TITLE_WIDTH,
      isFocused,
      placeholder: ORIGINS_PLACEHOLDER,
    },
    style,
  );
  const head = isFocused ? style.bold(title) : style.muted(title);
  return `${' '.repeat(INDENT)}${head}${field}`;
}

/**
 * The certificate choice and, once one is chosen, the origins it is offered
 * to. Shared by the library action and the new-recording form. The focused
 * row is required; the others yield when the frame is short.
 */
export function certificatePickerBlocks(
  picker: CertificatePicker,
  focus: PickerFocus,
  context: RenderContext,
): BodyBlock[] {
  const chosen = chosenCertificate(picker);
  const rank = (isFocused: boolean): number =>
    isFocused ? REQUIRED : UNFOCUSED_RANK;
  const warning =
    chosen?.status === 'expired'
      ? [
          {
            lines: [
              `${' '.repeat(INDENT)}${context.style.warning('! This certificate is expired: choose another one.')}`,
            ],
            rank: NOTE_RANK,
          },
        ]
      : [];
  return [
    {
      lines: [choiceLine(picker, focus === 'certificate', context)],
      rank: rank(focus === 'certificate'),
    },
    ...warning,
    ...(chosen === null
      ? []
      : [
          {
            lines: [originsLine(picker, focus === 'origins', context)],
            rank: rank(focus === 'origins'),
          },
        ]),
  ];
}
