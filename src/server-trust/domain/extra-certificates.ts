import { MAX_EXTRA_CA_PEM_CHARS } from './trust-limits.ts';

/** Keeps first occurrences, in order. */
export function trustedUnion(
  ...lists: readonly (readonly string[])[]
): readonly string[] {
  return [...new Set(lists.flat())];
}

/**
 * Merges the accepted chains of every origin, in origin order and without
 * repeats. A chain that would pass the PEM budget is dropped whole.
 */
export function collectExtraCertificates(
  chains: readonly (readonly string[])[],
): readonly string[] {
  const kept = new Set<string>();
  let size = 0;
  for (const chain of chains) {
    const fresh = [...new Set(chain)].filter((pem) => !kept.has(pem));
    const cost = fresh.reduce((sum, pem) => sum + pem.length, 0);
    if (size + cost > MAX_EXTRA_CA_PEM_CHARS) continue;
    for (const pem of fresh) kept.add(pem);
    size += cost;
  }
  return [...kept];
}
