import {
  normalizeOrigin,
  parseOriginsText,
  type CertificateAssignment,
  type OriginsError,
} from '../../shared/domain/certificate-assignment.ts';
import type { TextField } from './app-state.ts';
import type { CertificateView, LibraryCertificateView } from './app-views.ts';
import { emptyField } from './text-input.ts';

export const NO_CERTIFICATE_LABEL = 'No certificate';
export const STALE_ASSIGNMENT_NOTICE =
  'The assigned certificate is no longer in the vault.';

const ORIGIN_MESSAGES: Readonly<Record<OriginsError, string>> = {
  empty: 'Enter at least one origin (for example https://portal.example.test).',
  'invalid-origin': 'An origin is not a valid URL.',
  'not-https': 'Origins must use https.',
  'too-many': 'At most 32 origins are allowed.',
};

/**
 * "No certificate" plus the stored certificates as one cycle field, and the
 * origins the choice applies to. Shared by the library action and the form.
 */
export interface CertificatePicker {
  readonly certificates: readonly CertificateView[];
  /** 0 is "No certificate"; `n` is `certificates[n - 1]`. */
  readonly certificateIndex: number;
  readonly origins: TextField;
}

export type AssignmentOutcome =
  | {
      readonly kind: 'ok';
      /** `null` means the recording uses no certificate. */
      readonly assignment: CertificateAssignment | null;
    }
  | { readonly kind: 'error'; readonly message: string };

export function blankPicker(): CertificatePicker {
  return { certificates: [], certificateIndex: 0, origins: emptyField() };
}

export function chosenCertificate(
  picker: CertificatePicker,
): CertificateView | null {
  return picker.certificates[picker.certificateIndex - 1] ?? null;
}

/** Cycles the choice and wraps; the "No certificate" row is always there. */
export function cycleCertificate<T extends CertificatePicker>(
  picker: T,
  delta: number,
): T {
  const count = picker.certificates.length + 1;
  const next = (((picker.certificateIndex + delta) % count) + count) % count;
  return { ...picker, certificateIndex: next };
}

export interface PreselectRequest {
  readonly certificates: readonly CertificateView[];
  /** The recording's current assignment, joined with its vault status. */
  readonly current: LibraryCertificateView | undefined;
  /** The origins derived from the recording's events. */
  readonly suggested: readonly string[];
}

/** The picker for a saved recording, with a notice when its pick vanished. */
export function preselectPicker(request: PreselectRequest): {
  readonly picker: CertificatePicker;
  readonly notice: string | null;
} {
  const { certificates, current, suggested } = request;
  const found = certificates.findIndex((item) => item.id === current?.id);
  const origins = current === undefined ? suggested : current.origins;
  return {
    picker: {
      certificates,
      certificateIndex: found + 1,
      origins: emptyField(origins.join(' ')),
    },
    notice: current !== undefined && found < 0 ? STALE_ASSIGNMENT_NOTICE : null,
  };
}

/** What saving the picker means, or the inline message that refuses it. */
export function resolveAssignment(
  picker: CertificatePicker,
): AssignmentOutcome {
  const chosen = chosenCertificate(picker);
  if (chosen === null) return { kind: 'ok', assignment: null };
  if (chosen.status === 'expired') {
    return {
      kind: 'error',
      message: `The certificate "${chosen.label}" is expired.`,
    };
  }
  const parsed = parseOriginsText(picker.origins.value);
  if (!parsed.isValid) {
    return { kind: 'error', message: ORIGIN_MESSAGES[parsed.error] };
  }
  return {
    kind: 'ok',
    assignment: { id: chosen.id, origins: parsed.origins },
  };
}

/** The https origin of a start URL; empty when blank or not https. */
export function originOfStartUrl(startUrl: string): string {
  return normalizeOrigin(startUrl) ?? '';
}
