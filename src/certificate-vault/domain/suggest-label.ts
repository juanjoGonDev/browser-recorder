import { MAX_LABEL_LENGTH } from './certificate-label.ts';
import { parseSubjectFields } from './subject-fields.ts';

const NON_PRINTABLE = /\p{C}/gu;
const TRAILING_IDENTIFIER = /\s+-\s+(?:NIF\s+)?[A-Za-z0-9]{8,10}$/iu;
const IDENTIFIER_TOKEN =
  /(?<![A-Za-z0-9])(?=[A-Za-z0-9]*\d)[A-Za-z0-9]{8,10}(?![A-Za-z0-9])/u;
const FALLBACK_LABEL = 'Certificate';
const FIRST_SUFFIX = 2;

const clean = (text: string): string =>
  text.replace(NON_PRINTABLE, '').replace(/\s+/gu, ' ').trim();

const hasIdentifier = (text: string): boolean => IDENTIFIER_TOKEN.test(text);

function stripTrailingIdentifier(commonName: string): string {
  const match = TRAILING_IDENTIFIER.exec(commonName);
  if (match === null) return commonName;
  return hasIdentifier(match[0])
    ? commonName.slice(0, match.index)
    : commonName;
}

/** The first usable candidate that carries no DNI/NIE/NIF-like token. */
function pickBase(subject: string): string {
  const fields = parseSubjectFields(subject);
  const name =
    fields.givenName !== undefined && fields.surname !== undefined
      ? `${fields.givenName} ${fields.surname}`
      : '';
  const commonName = stripTrailingIdentifier(fields.commonName ?? '');
  const candidates = [name, commonName, fields.organization ?? ''];
  for (const candidate of candidates.map(clean)) {
    if (candidate !== '' && !hasIdentifier(candidate)) return candidate;
  }
  return FALLBACK_LABEL;
}

const fit = (text: string, suffix: string): string =>
  `${Array.from(text)
    .slice(0, MAX_LABEL_LENGTH - suffix.length)
    .join('')
    .trim()}${suffix}`;

/** A prefilled, editable label that never contains the holder's identifier. */
export function suggestLabel(
  subject: string,
  existingLabels: readonly string[],
): string {
  const base = pickBase(subject);
  const taken = new Set(existingLabels.map((label) => label.toLowerCase()));
  let candidate = fit(base, '');
  for (let n = FIRST_SUFFIX; taken.has(candidate.toLowerCase()); n += 1) {
    candidate = fit(base, ` (${String(n)})`);
  }
  return candidate;
}
