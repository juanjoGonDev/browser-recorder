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

export interface Probe {
  readonly arm: (...args: never[]) => unknown;
  readonly read: (...args: never[]) => unknown;
  readonly release?: (...args: never[]) => unknown;
  readonly args: readonly unknown[];
  readonly lookupMs: () => number;
}

export interface Probed {
  readonly type: string;
  readonly worlds: readonly number[];
  readonly states: readonly unknown[];
}

export interface Scrolling {
  readonly withSession: <T>(
    ...call: [
      target: {
        readonly page: unknown;
        readonly chain: readonly unknown[];
        readonly lookupMs: () => number;
      },
      run: (session: FakeScrollSession) => Promise<T>,
    ]
  ) => Promise<T>;
  readonly probeElement: (
    session: FakeScrollSession,
    chain: readonly unknown[],
    probe: Probe,
  ) => Promise<Probed>;
  readonly worldsOf: (session: FakeScrollSession) => Promise<number[]>;
  readonly callInWorld: (
    ...call: [
      where: { session: FakeScrollSession; world: number },
      fn: (...args: never[]) => unknown,
      args: readonly unknown[],
    ]
  ) => Promise<unknown>;
  readonly scrollTo: (
    page: unknown,
    chain: readonly unknown[],
    position: readonly [number, number],
  ) => Promise<void>;
  readonly scrollWithin: (
    ...call: [
      page: unknown,
      chain: readonly unknown[],
      options: {
        position: readonly [number, number];
        lookupMs: () => number;
      },
    ]
  ) => Promise<void>;
  readonly positionOf: (
    page: unknown,
    chain: readonly unknown[],
    lookupMs: () => number,
  ) => Promise<readonly [number, number] | null>;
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
