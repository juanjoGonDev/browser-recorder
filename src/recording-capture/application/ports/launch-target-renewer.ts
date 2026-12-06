import type { LaunchTarget } from './browser-launcher.ts';

/**
 * Hands out a fresh target at restart and waits for final plan cleanup at end.
 */
export interface LaunchTargetRenewer {
  renew(): Promise<LaunchTarget>;
  release(): Promise<void>;
}
