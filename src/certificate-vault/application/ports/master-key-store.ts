/**
 * Holds the 32-byte vault key in the operating system keystore. Failures are
 * thrown as `VaultFailure` with kind `keystore-unavailable`.
 */
export interface MasterKeyStore {
  /** `null` means no key is stored (not a failure). */
  load(): Promise<Uint8Array | null>;
  save(key: Uint8Array): Promise<void>;
}
