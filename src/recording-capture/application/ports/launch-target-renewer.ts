import type { LaunchTarget } from './browser-launcher.ts';

export interface RenewedLaunchTarget {
  readonly target: LaunchTarget;
  readonly warnings: readonly string[];
}

/**
 * Hands out a fresh target at restart and waits for final plan cleanup at end.
 */
export interface LaunchTargetRenewer {
  renew(): Promise<RenewedLaunchTarget>;
  release(): Promise<void>;
}
