import { VaultFailure } from './vault-errors.ts';

export interface VaultEntry {
  readonly id: string;
  readonly label: string;
  readonly subject: string;
  readonly commonName: string;
  readonly issuer: string;
  readonly validFrom: string;
  readonly validTo: string;
  readonly fingerprint256: string;
  readonly importedAt: string;
  readonly pfx: string;
  readonly passphrase: string;
}

export interface VaultContents {
  readonly entries: readonly VaultEntry[];
}

const ENTRY_FIELDS = [
  'id',
  'label',
  'subject',
  'commonName',
  'issuer',
  'validFrom',
  'validTo',
  'fingerprint256',
  'importedAt',
  'pfx',
  'passphrase',
] as const;

const unreadable = (): VaultFailure =>
  new VaultFailure({ kind: 'vault-unreadable' });

export function serializeContents(contents: VaultContents): string {
  return JSON.stringify({ entries: contents.entries });
}

function parseEntry(value: unknown): VaultEntry {
  if (typeof value !== 'object' || value === null) throw unreadable();
  const source = value as Record<string, unknown>;
  const entry: Record<string, string> = {};
  for (const field of ENTRY_FIELDS) {
    const text = source[field];
    if (typeof text !== 'string') throw unreadable();
    entry[field] = text;
  }
  return entry as unknown as VaultEntry;
}

export function parseContents(text: string): VaultContents {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw unreadable();
  }
  const entries = (value as { entries?: unknown } | null)?.entries;
  if (!Array.isArray(entries)) throw unreadable();
  return { entries: entries.map(parseEntry) };
}

export function findByFingerprint(
  entries: readonly VaultEntry[],
  fingerprint256: string,
): VaultEntry | undefined {
  const wanted = fingerprint256.toUpperCase();
  return entries.find((entry) => entry.fingerprint256.toUpperCase() === wanted);
}
