import { trustedUnion } from '../domain/extra-certificates.ts';
import type { TrustStore } from './ports/trust-store.ts';

const doNothing = (): void => undefined;

function systemOrEmpty(store: TrustStore): readonly string[] {
  try {
    return store.system();
  } catch {
    return [];
  }
}

/**
 * Makes Node's default CA list `default + system + extra` and returns a
 * restore that puts the original back once. Any failure leaves the list as it
 * was and returns a no-op.
 */
export function trustExtraCertificates(
  store: TrustStore,
  extra: readonly string[],
): () => void {
  let original: readonly string[];
  try {
    original = store.defaults();
    store.replaceDefaults(trustedUnion(original, systemOrEmpty(store), extra));
  } catch {
    return doNothing;
  }
  let isRestored = false;
  return () => {
    if (isRestored) return;
    isRestored = true;
    try {
      store.replaceDefaults(original);
    } catch {
      // Nothing more can be done; the next launch builds its own list.
    }
  };
}
