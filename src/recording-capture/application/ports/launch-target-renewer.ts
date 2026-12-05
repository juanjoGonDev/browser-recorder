import type { LaunchTarget } from './browser-launcher.ts';

/**
 * Hands out a fresh launch target for each restart: the composition releases
 * the previous plan and plans anew, so the run never copies launch options.
 */
export interface LaunchTargetRenewer {
  renew(): Promise<LaunchTarget>;
}
