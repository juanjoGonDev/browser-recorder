import { describe, expect, it } from 'vitest';
import type {
  LaunchPlan,
  LaunchPlanner,
} from '../../../src/composition/browser-launch-plan.ts';
import { createRenewablePlan } from '../../../src/composition/renewable-plan.ts';
import type { BrowserChoice } from '../../../src/shared/domain/browser-choice.ts';

const chosen: BrowserChoice = {
  browserId: 'chrome',
  profileMode: 'copy-of-real',
  sourceProfile: 'Default',
};
const managedChoice: BrowserChoice = {
  browserId: 'chrome',
  profileMode: 'managed',
  sourceProfile: null,
};

interface Rig {
  readonly planner: LaunchPlanner;
  readonly plans: { readonly plan: LaunchPlan; releases: number }[];
  readonly requested: BrowserChoice[];
  failNextPlan(): void;
  returnChoiceForNextPlan(choice: BrowserChoice): void;
  setWarningsForNextPlan(warnings: readonly string[]): void;
}

function createRig(releaseError: Error | null = null): Rig {
  const plans: Rig['plans'] = [];
  const requested: BrowserChoice[] = [];
  let shouldFail = false;
  let nextChoice: BrowserChoice | null = null;
  let nextWarnings: readonly string[] = [];
  const planner: LaunchPlanner = {
    forRecording: (choice) => {
      requested.push(choice);
      if (shouldFail) {
        shouldFail = false;
        return Promise.reject(new Error('profile locked'));
      }
      const entry = { releases: 0 };
      const planChoice = nextChoice ?? choice;
      nextChoice = null;
      const warnings = nextWarnings;
      nextWarnings = [];
      const plan: LaunchPlan = {
        choice: planChoice,
        target: {
          executablePath: '/x',
          userDataDir:
            choice.profileMode === 'managed'
              ? '/managed-profile'
              : `/copy-${String(plans.length)}`,
          browserArgs: [],
          shouldUseRealKeychain: false,
        },
        warnings,
        release: () => {
          entry.releases += 1;
          return releaseError === null
            ? Promise.resolve()
            : Promise.reject(releaseError);
        },
      };
      plans.push(Object.assign(entry, { plan }));
      return Promise.resolve(plan);
    },
    forReplay: () => Promise.reject(new Error('not used')),
  };
  return {
    planner,
    plans,
    requested,
    failNextPlan: () => {
      shouldFail = true;
    },
    returnChoiceForNextPlan: (choice) => {
      nextChoice = choice;
    },
    setWarningsForNextPlan: (warnings) => {
      nextWarnings = [...warnings];
    },
  };
}

function releasesOf(rig: Rig): number[] {
  return rig.plans.map((entry) => entry.releases);
}

describe('src/composition/renewable-plan.ts', () => {
  it('releases the current plan and plans again for the same choice', async () => {
    const rig = createRig();
    const first = await rig.planner.forRecording(chosen);
    rig.requested.length = 0;
    const holder = createRenewablePlan(rig.planner, first);
    const { target } = await holder.renew();
    expect(rig.requested).toEqual([chosen]);
    expect(target.userDataDir).toBe('/copy-1');
    expect(releasesOf(rig)).toEqual([1, 0]);
  });

  it('keeps the managed profile directory across a recording restart', async () => {
    const rig = createRig();
    const first = await rig.planner.forRecording(managedChoice);
    const holder = createRenewablePlan(rig.planner, first);

    const renewed = await holder.renew();

    expect(rig.requested).toEqual([managedChoice, managedChoice]);
    expect(renewed.target.userDataDir).toBe(first.target.userDataDir);
  });

  it('returns warnings from the fresh plan with its target', async () => {
    const rig = createRig();
    const first = await rig.planner.forRecording(chosen);
    rig.setWarningsForNextPlan(['Brave is running again']);
    const holder = createRenewablePlan(rig.planner, first);

    await expect(holder.renew()).resolves.toMatchObject({
      target: { userDataDir: '/copy-1' },
      warnings: ['Brave is running again'],
    });
  });

  it('releases and rejects a renewed plan that resolves to another browser', async () => {
    const rig = createRig();
    const initial = await rig.planner.forRecording(chosen);
    const holder = createRenewablePlan(rig.planner, initial);
    rig.returnChoiceForNextPlan({
      browserId: 'bundled',
      profileMode: 'ephemeral',
      sourceProfile: null,
    });

    await expect(holder.renew()).rejects.toThrow('browser choice changed');
    expect(releasesOf(rig)).toEqual([1, 1]);
  });

  it('releases every plan exactly once across renews and release', async () => {
    const rig = createRig();
    const holder = createRenewablePlan(
      rig.planner,
      await rig.planner.forRecording(chosen),
    );
    await holder.renew();
    await holder.renew();
    await holder.release();
    await holder.release();
    expect(releasesOf(rig)).toEqual([1, 1, 1]);
  });

  it('makes overlapping final releases await the same cleanup', async () => {
    const rig = createRig();
    const planned = await rig.planner.forRecording(chosen);
    let finishRelease: (() => void) | undefined;
    const pendingRelease = new Promise<void>((resolve) => {
      finishRelease = resolve;
    });
    const initial = { ...planned, release: () => pendingRelease };
    const holder = createRenewablePlan(rig.planner, initial);
    const first = holder.release();
    const second = holder.release();
    let isFinished = false;
    void second.then(() => {
      isFinished = true;
    });
    await Promise.resolve();

    expect(second).toBe(first);
    expect(isFinished).toBe(false);
    finishRelease?.();
    await second;
    expect(isFinished).toBe(true);
  });

  it('rejects a renew after release', async () => {
    const rig = createRig();
    const holder = createRenewablePlan(
      rig.planner,
      await rig.planner.forRecording(chosen),
    );
    await holder.release();
    await expect(holder.renew()).rejects.toThrow('released');
    expect(rig.plans).toHaveLength(1);
  });

  it('holds nothing after a failed plan and renews again later', async () => {
    const rig = createRig();
    const holder = createRenewablePlan(
      rig.planner,
      await rig.planner.forRecording(chosen),
    );
    rig.failNextPlan();
    await expect(holder.renew()).rejects.toThrow('profile locked');
    await holder.renew();
    await holder.release();
    expect(releasesOf(rig)).toEqual([1, 1]);
  });

  it('releases once when the failed attempt is followed by release', async () => {
    const rig = createRig();
    const holder = createRenewablePlan(
      rig.planner,
      await rig.planner.forRecording(chosen),
    );
    rig.failNextPlan();
    await expect(holder.renew()).rejects.toThrow('profile locked');
    await holder.release();
    expect(releasesOf(rig)).toEqual([1]);
  });

  it('ignores a failing release while renewing', async () => {
    const rig = createRig(new Error('busy'));
    const holder = createRenewablePlan(
      rig.planner,
      await rig.planner.forRecording(chosen),
    );
    await expect(holder.renew()).resolves.toMatchObject({
      target: { userDataDir: '/copy-1' },
    });
    await expect(holder.release()).resolves.toBeUndefined();
  });
});
