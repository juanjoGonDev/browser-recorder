import type { InspectedCertificate } from '../domain/inspection-result.ts';

export interface PendingImportData {
  readonly pfxBase64: string;
  readonly passphrase: string;
  readonly inspection: InspectedCertificate;
}

export interface PendingImportEntry extends PendingImportData {
  readonly token: string;
}

/**
 * The single in-memory place the step 1 secrets live until step 2 stores them
 * or the import is dropped. Only the opaque token travels to the caller.
 */
export interface PendingImportSlot {
  /** Replaces whatever was held and returns the new token. */
  put(data: PendingImportData): string;
  /** An unknown token is a programming error: a plain `Error`. */
  get(token: string): PendingImportEntry;
  /** Empties the slot only when the token is the current one. */
  discard(token: string): void;
  clear(): void;
}

export function createPendingImportSlot(
  newToken: () => string,
): PendingImportSlot {
  let held: PendingImportEntry | null = null;
  return {
    put(data) {
      held = { token: newToken(), ...data };
      return held.token;
    },
    get(token) {
      if (held === null || held.token !== token) {
        throw new Error('Unknown pending import token.');
      }
      return held;
    },
    discard(token) {
      if (held?.token === token) held = null;
    },
    clear() {
      held = null;
    },
  };
}
