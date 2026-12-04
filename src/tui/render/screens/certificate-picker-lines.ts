import type { CertificatePicker } from '../../domain/certificate-picker.ts';
import {
  NO_CERTIFICATE_LABEL,
  chosenCertificate,
} from '../../domain/certificate-picker.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import { describeCertificateStatus } from '../certificate-status-label.ts';
import { fitLabel } from '../fit-label.ts';
import { cellWidth } from '../layout.ts';
import { renderField } from '../field-view.ts';
import type { RenderContext } from '../screen-view.ts';

const TITLE_WIDTH = 12;
const INDENT = 2;
/** The two arrows, their spaces and the space before the position. */
const ARROWS_AND_SPACES_WIDTH = 5;
const ORIGINS_PLACEHOLDER = 'https://example.test';

export type PickerFocus = 'certificate' | 'origins' | null;

/** Room left for the label once the title, arrows, status and position fit. */
function labelRoom(
  context: RenderContext,
  fixed: { readonly status: string; readonly position: string },
): number {
  return (
    context.width -
    INDENT -
    TITLE_WIDTH -
    ARROWS_AND_SPACES_WIDTH -
    cellWidth(` (${fixed.status})`) -
    cellWidth(fixed.position)
  );
}

function choiceText(
  picker: CertificatePicker,
  position: string,
  context: RenderContext,
): string {
  const chosen = chosenCertificate(picker);
  if (chosen === null) return NO_CERTIFICATE_LABEL;
  const status = describeCertificateStatus(chosen.status, chosen.daysLeft);
  const room = Math.max(1, labelRoom(context, { status, position }));
  return `${fitLabel(sanitize(chosen.label), room)} (${status})`;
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
 * to. Shared by the library action and the new-recording form.
 */
export function certificatePickerLines(
  picker: CertificatePicker,
  focus: PickerFocus,
  context: RenderContext,
): string[] {
  const chosen = chosenCertificate(picker);
  const warning =
    chosen?.status === 'expired'
      ? [
          `${' '.repeat(INDENT)}${context.style.warning('! This certificate is expired: choose another one.')}`,
        ]
      : [];
  return [
    choiceLine(picker, focus === 'certificate', context),
    ...warning,
    ...(chosen === null
      ? []
      : [originsLine(picker, focus === 'origins', context)]),
  ];
}
