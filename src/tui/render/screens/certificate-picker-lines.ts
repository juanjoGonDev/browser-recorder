import type { CertificatePicker } from '../../domain/certificate-picker.ts';
import {
  NO_CERTIFICATE_LABEL,
  chosenCertificate,
} from '../../domain/certificate-picker.ts';
import { sanitize } from '../../../shared/domain/terminal-text.ts';
import { describeCertificateStatus } from '../certificate-status-label.ts';
import { renderField } from '../field-view.ts';
import type { RenderContext } from '../screen-view.ts';

const TITLE_WIDTH = 12;
const INDENT = 2;
const ORIGINS_PLACEHOLDER = 'https://example.test';

export type PickerFocus = 'certificate' | 'origins' | null;

function choiceText(picker: CertificatePicker): string {
  const chosen = chosenCertificate(picker);
  if (chosen === null) return NO_CERTIFICATE_LABEL;
  const status = describeCertificateStatus(chosen.status, chosen.daysLeft);
  return `${sanitize(chosen.label)} (${status})`;
}

function choiceLine(
  picker: CertificatePicker,
  isFocused: boolean,
  context: RenderContext,
): string {
  const { style } = context;
  const title = 'Certificate'.padEnd(TITLE_WIDTH);
  const text = choiceText(picker);
  const value = isFocused ? style.accent(`◂ ${text} ▸`) : text;
  const position = `${String(picker.certificateIndex + 1)}/${String(picker.certificates.length + 1)}`;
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
