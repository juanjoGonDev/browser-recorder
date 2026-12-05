export interface SubjectFields {
  readonly givenName?: string;
  readonly surname?: string;
  readonly commonName?: string;
  readonly organization?: string;
}

const FIELD_BY_KEY: Readonly<Record<string, keyof SubjectFields>> = {
  GN: 'givenName',
  SN: 'surname',
  CN: 'commonName',
  O: 'organization',
};

/** Reads the multi-line subject of an X.509 certificate; the first repeat wins. */
export function parseSubjectFields(subject: string): SubjectFields {
  const fields: Partial<Record<keyof SubjectFields, string>> = {};
  for (const line of subject.split(/\r?\n/u)) {
    const separator = line.indexOf('=');
    if (separator < 0) continue;
    const field = FIELD_BY_KEY[line.slice(0, separator).trim()];
    const value = line.slice(separator + 1).trim();
    if (field !== undefined && value !== '' && fields[field] === undefined) {
      fields[field] = value;
    }
  }
  return fields;
}
