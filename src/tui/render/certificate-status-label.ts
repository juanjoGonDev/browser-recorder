import type {
  CertificateStatusView,
  LibraryCertificateView,
} from '../domain/app-views.ts';

const EXPIRY_LENGTH = 10;
/** Spanish NIF/DNI, NIE and company tax ids: shapes the TUI never shows. */
const IDENTIFIER_PATTERN = new RegExp(
  String.raw`(?:\s*-\s*)?(?:\b(?:NIF|DNI|NIE)\s+)?\b(?:\d{8}[A-Z]|[XYZ]\d{7}[A-Z]|[A-HJNP-SUVW]\d{7}[0-9A-J])\b`,
  'giu',
);

/** The status in words; the days left only matter when it is running out. */
export function describeCertificateStatus(
  status: CertificateStatusView,
  daysLeft: number,
): string {
  if (status === 'valid') return 'valid';
  if (status === 'expired') return 'expired';
  const unit = daysLeft === 1 ? 'day' : 'days';
  return `expiring soon (${String(daysLeft)} ${unit})`;
}

/** `YYYY-MM-DD` from an ISO timestamp; anything else is shown as is. */
export function formatExpiry(validTo: string): string {
  const isIso = /^\d{4}-\d{2}-\d{2}/u.test(validTo);
  return isIso ? validTo.slice(0, EXPIRY_LENGTH) : validTo;
}

/** A common name without a personal or tax identifier, for any frame. */
export function hideIdentifier(commonName: string): string {
  return commonName.replace(IDENTIFIER_PATTERN, '').trim();
}

/** The library cell as its parts, so a narrow cell can cut the label alone. */
export interface RowCertificateParts {
  readonly marker: string;
  readonly label: string;
  /** The status word, kept whole whenever the label can still be read. */
  readonly suffix: string;
  /** The status word when the full one would leave no room for the label. */
  readonly shortSuffix: string;
}

const NO_SUFFIX = { suffix: '', shortSuffix: '' };

export function rowCertificateParts(
  certificate: LibraryCertificateView,
): RowCertificateParts {
  const { label, status } = certificate;
  if (status === 'unknown') {
    return { marker: '?', label: 'certificate status unknown', ...NO_SUFFIX };
  }
  if (status === 'missing' || label === null) {
    return { marker: '!', label: 'certificate missing', ...NO_SUFFIX };
  }
  if (status === 'expired') {
    return { marker: '!', label, suffix: ' (expired)', shortSuffix: ' (exp.)' };
  }
  if (status === 'expiring-soon') {
    return {
      marker: '!',
      label,
      suffix: ' (expiring soon)',
      shortSuffix: ' (soon)',
    };
  }
  return { marker: '✓', label, ...NO_SUFFIX };
}

/** The library row's certificate cell: a marker, and `!` when it needs action. */
export function describeRowCertificate(
  certificate: LibraryCertificateView,
): string {
  const { marker, label, suffix } = rowCertificateParts(certificate);
  return `${marker} ${label}${suffix}`;
}
