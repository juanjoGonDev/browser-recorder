import type { LaunchTarget } from '../recording-capture/application/ports/browser-launcher.ts';
import type { LaunchTargetRenewer } from '../recording-capture/application/ports/launch-target-renewer.ts';
import type { LaunchPlan, LaunchPlanner } from './browser-launch-plan.ts';

export interface RenewablePlan extends LaunchTargetRenewer {
  /** Releases whatever plan is held; safe to call again. */
  release(): Promise<void>;
}

function isSameChoice(left: LaunchPlan['choice'], right: LaunchPlan['choice']) {
  return (
    left.browserId === right.browserId &&
    left.profileMode === right.profileMode &&
    left.sourceProfile === right.sourceProfile
  );
}

/** Releasing is cleanup: it must never turn a good run into a failure. */
async function releaseQuietly(plan: LaunchPlan | null): Promise<void> {
  if (plan === null) return;
  await plan.release().catch(() => undefined);
}

/**
 * Holds the one live plan of a recording. Each restart releases it and plans
 * again for the choice the recording started with, so a copy of a real
 * profile is copied afresh and never leaks; a failed plan leaves nothing held.
 */
export function createRenewablePlan(
  planner: LaunchPlanner,
  initial: LaunchPlan,
): RenewablePlan {
  let current: LaunchPlan | null = initial;
  const choice = initial.choice;
  let isReleased = false;
  let finalRelease: Promise<void> | null = null;
  const drop = async (): Promise<void> => {
    const held = current;
    current = null;
    await releaseQuietly(held);
  };
  return {
    renew: async (): Promise<LaunchTarget> => {
      if (isReleased)
        throw new Error(
          'The recording has already released its browser profile.',
        );
      await drop();
      const next = await planner.forRecording(choice);
      if (!isSameChoice(next.choice, choice)) {
        await releaseQuietly(next);
        throw new Error('The recording restart browser choice changed.');
      }
      current = next;
      return next.target;
    },
    release: () => {
      isReleased = true;
      finalRelease ??= drop();
      return finalRelease;
    },
  };
}
