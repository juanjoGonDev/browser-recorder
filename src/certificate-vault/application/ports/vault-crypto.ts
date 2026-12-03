import type { Sealed } from '../../domain/vault-envelope.ts';

export interface VaultCrypto {
  /** 32 fresh random bytes. */
  newKey(): Uint8Array;
  /** A fresh UUID, used for entry ids and pending-import tokens. */
  newId(): string;
  /** A short public identifier of a key: it reveals nothing usable about it. */
  keyIdOf(key: Uint8Array): string;
  seal(key: Uint8Array, plaintext: string, aad: string): Sealed;
  /** `null` is any authentication or decryption failure. */
  open(key: Uint8Array, sealed: Sealed, aad: string): string | null;
}
