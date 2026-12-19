import { VaultFailure } from './vault-errors.ts';

export const VAULT_FORMAT = 'browser-recorder-certificate-vault';
export const VAULT_VERSION = 1;

/** AES-GCM output, each part base64. */
export interface Sealed {
  readonly iv: string;
  readonly tag: string;
  readonly data: string;
}

export interface VaultEnvelope extends Sealed {
  readonly format: typeof VAULT_FORMAT;
  readonly version: typeof VAULT_VERSION;
  readonly keyId: string;
}

const AAD_PREFIX = 'browser-recorder/certificate-vault/v1/';
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/u;

const unreadable = (): VaultFailure =>
  new VaultFailure({ kind: 'vault-unreadable' });

/** Binds the ciphertext to the key it was sealed with. */
export function aadFor(keyId: string): string {
  return `${AAD_PREFIX}${keyId}`;
}

export function serializeEnvelope(keyId: string, sealed: Sealed): string {
  const envelope: VaultEnvelope = {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    keyId,
    iv: sealed.iv,
    tag: sealed.tag,
    data: sealed.data,
  };
  return JSON.stringify(envelope);
}

function parseJson(text: string): Record<string, unknown> {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw unreadable();
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw unreadable();
  }
  return value as Record<string, unknown>;
}

function base64Field(source: Record<string, unknown>, name: string): string {
  const value = source[name];
  if (typeof value !== 'string' || !BASE64.test(value)) throw unreadable();
  return value;
}

/** Any malformed or foreign file is `vault-unreadable`, never a partial parse. */
export function parseEnvelope(text: string): VaultEnvelope {
  const source = parseJson(text);
  const keyId = source['keyId'];
  const isKnown =
    source['format'] === VAULT_FORMAT && source['version'] === VAULT_VERSION;
  if (!isKnown || typeof keyId !== 'string' || keyId === '') {
    throw unreadable();
  }
  return {
    format: VAULT_FORMAT,
    version: VAULT_VERSION,
    keyId,
    iv: base64Field(source, 'iv'),
    tag: base64Field(source, 'tag'),
    data: base64Field(source, 'data'),
  };
}

export function assertKeyId(envelope: VaultEnvelope, keyId: string): void {
  if (envelope.keyId !== keyId) throw unreadable();
}
