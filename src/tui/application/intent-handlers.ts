import type { Intent } from '../domain/intent.ts';

export type Handler<K extends Intent['kind']> = (
  intent: Extract<Intent, { kind: K }>,
) => Promise<void> | void;

/** One handler per intent kind, so a new intent cannot be forgotten. */
export type Handlers = { readonly [K in Intent['kind']]: Handler<K> };
