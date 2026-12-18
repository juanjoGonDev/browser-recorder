import type { ServerTrust } from '../../src/composition/server-trust-wiring.ts';

export interface FakeServerTrustOptions {
  /** What `complete` resolves with. */
  readonly result?: readonly string[];
  /** Makes `complete` reject, like a port that failed unexpectedly. */
  readonly shouldReject?: boolean;
}

export interface FakeServerTrust extends ServerTrust {
  /** The origins of every `complete` call. */
  readonly completeCalls: (readonly string[])[];
  /** The extra PEMs of every `trust` call. */
  readonly trustCalls: (readonly string[])[];
  /** How many times a returned restore actually ran. */
  readonly restoreCount: () => number;
  /** `complete`, `trust` and `restore` in the order they happened. */
  readonly events: string[];
}

/** A `ServerTrust` that records its calls and never touches Node's CA list. */
export function createFakeServerTrust(
  options: FakeServerTrustOptions = {},
): FakeServerTrust {
  const completeCalls: (readonly string[])[] = [];
  const trustCalls: (readonly string[])[] = [];
  const events: string[] = [];
  let restored = 0;
  return {
    completeCalls,
    trustCalls,
    events,
    restoreCount: () => restored,
    complete: (origins) => {
      completeCalls.push(origins);
      events.push('complete');
      return options.shouldReject === true
        ? Promise.reject(new Error('completion failed'))
        : Promise.resolve(options.result ?? []);
    },
    trust: (extra) => {
      trustCalls.push(extra);
      events.push('trust');
      let isRestored = false;
      return () => {
        if (isRestored) return;
        isRestored = true;
        restored += 1;
        events.push('restore');
      };
    },
  };
}
