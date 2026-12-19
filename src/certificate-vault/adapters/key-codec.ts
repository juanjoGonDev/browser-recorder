import { VaultFailure, type KeystoreReason } from '../domain/vault-errors.ts';

const KEY_BYTES = 32;
const KEY_TEXT = /^[A-Za-z0-9+/=]{44}$/u;

export function keystoreFailure(reason: KeystoreReason): VaultFailure {
  return new VaultFailure({ kind: 'keystore-unavailable', reason });
}

/**
 * The key as the base64 text every keystore stores. Anything that is not a
 * 32-byte key is refused, so shell-significant text can never be built.
 */
export function encodeKey(key: Uint8Array): string {
  const text = Buffer.from(key).toString('base64');
  if (key.length !== KEY_BYTES || !KEY_TEXT.test(text)) {
    throw keystoreFailure('failed');
  }
  return text;
}

/** `null` when the text is not a stored key (a tool printed something else). */
export function decodeKey(text: string): Uint8Array | null {
  const trimmed = text.trim();
  if (!KEY_TEXT.test(trimmed)) return null;
  return new Uint8Array(Buffer.from(trimmed, 'base64'));
}

/** Every save is verified by reading the key back. */
export function assertReadBack(
  stored: Uint8Array | null,
  key: Uint8Array,
): void {
  const isSame =
    stored !== null && Buffer.from(stored).equals(Buffer.from(key));
  if (!isSame) throw keystoreFailure('verify-mismatch');
}
