import { scrollPrelude } from '../../src/script-generation/domain/scroll-prelude.ts';

export interface FakeScrollSession {
  readonly send: (
    method: string,
    params?: Record<string, unknown>,
  ) => Promise<unknown>;
  readonly detach: () => Promise<void>;
}

export interface FakeScrollContext {
  readonly newCDPSession: (target: unknown) => Promise<FakeScrollSession>;
}

export interface Scrolling {
  readonly scrollTo: (
    page: unknown,
    chain: readonly unknown[],
    position: readonly [number, number],
  ) => Promise<void>;
}

interface ScrollModule {
  readonly createScrolling: (
    context: FakeScrollContext,
    settings: { readonly elementTimeoutMs: number },
  ) => Scrolling;
}

/** Evaluates the scroll runtime the way a generated script carries it. */
export function loadScrollPrelude(): ScrollModule {
  // The prelude is source text for a script: evaluating it is the point.
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const factory = new Function(
    `${scrollPrelude}\nreturn { createScrolling };`,
  ) as () => ScrollModule;
  return factory();
}
