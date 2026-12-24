export type InterruptSignal = 'SIGINT' | 'SIGTERM' | 'SIGHUP' | 'SIGBREAK';

export type CliOutcome =
  | { readonly kind: 'success' }
  | { readonly kind: 'failure' }
  | { readonly kind: 'usage' }
  /** A pick-first matched nothing or a repeat ran out of iterations. */
  | { readonly kind: 'not-found' }
  /** The run succeeded and at least one assertion is `false`. */
  | { readonly kind: 'assertion-false' }
  | { readonly kind: 'interrupted'; readonly signal: InterruptSignal };

const EXIT_SUCCESS = 0;
const EXIT_FAILURE = 1;
const EXIT_USAGE = 2;
const EXIT_NOT_FOUND = 3;
const EXIT_ASSERTION_FALSE = 4;
/** By shell convention a signal ends a process with 128 plus its number. */
const SIGNAL_EXIT_BASE = 128;
const SIGNAL_NUMBERS: Readonly<Record<InterruptSignal, number>> = {
  SIGHUP: 1,
  SIGINT: 2,
  SIGTERM: 15,
  SIGBREAK: 21,
};

export function exitCodeFor(outcome: CliOutcome): number {
  switch (outcome.kind) {
    case 'success':
      return EXIT_SUCCESS;
    case 'failure':
      return EXIT_FAILURE;
    case 'usage':
      return EXIT_USAGE;
    case 'not-found':
      return EXIT_NOT_FOUND;
    case 'assertion-false':
      return EXIT_ASSERTION_FALSE;
    case 'interrupted':
      return SIGNAL_EXIT_BASE + SIGNAL_NUMBERS[outcome.signal];
  }
}
