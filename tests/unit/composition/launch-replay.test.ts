import { describe, expect, it, vi } from 'vitest';

import type { ClientCertificateSource } from '../../../src/replay/application/ports/client-certificate-source.ts';
import type { LaunchPlan } from '../../../src/composition/browser-launch-plan.ts';
import {
  launchReplay,
  type ReplayLaunchDeps,
} from '../../../src/composition/launch-replay.ts';
import {
  RECORDED_TIMING,
  humanTiming,
} from '../../../src/shared/domain/replay-timing.ts';
import {
  BRAVE_CHOICE,
  BRAVE_TARGET,
  BUNDLED_CHOICE,
  BUNDLED_TARGET,
} from '../../support/browser-fixtures.ts';
import { createFakeSpawner } from '../../support/composition-fakes.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';

const RECORDING = recordingOf(
  [
    { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://example.com/' },
    { kind: 'reload', offsetMs: 700, pageId: 'page1' },
  ],
  { slug: 'demo', browser: BRAVE_CHOICE },
);

function setup(
  overrides: {
    plan?: Partial<LaunchPlan>;
    isInstalled?: boolean;
    planFailure?: Error;
    parentEnv?: Record<string, string>;
    recording?: Recording;
  } = {},
) {
  const spawner = createFakeSpawner();
  const release = vi.fn(() => Promise.resolve());
  const plan: LaunchPlan = {
    choice: BRAVE_CHOICE,
    target: BRAVE_TARGET,
    warnings: [],
    release,
    ...overrides.plan,
  };
  const deps: ReplayLaunchDeps = {
    library: {
      regenerateScript: () => Promise.resolve(overrides.recording ?? RECORDING),
    },
    planner: {
      forReplay: () =>
        overrides.planFailure
          ? Promise.reject(overrides.planFailure)
          : Promise.resolve(plan),
    },
    installation: {
      isInstalled: () => Promise.resolve(overrides.isInstalled ?? true),
    },
    replay: {
      spawner,
      nodePath: '/usr/bin/node',
      cancelGraceMs: 3000,
      cwd: '/pkg',
      scriptPathOf: (slug) => `/library/${slug}/script.mjs`,
      parentEnv: overrides.parentEnv ?? {},
    },
  };
  return { deps, spawner, release };
}

describe('src/composition/launch-replay.ts', () => {
  it('regenerates, plans and spawns the script with the launch environment', async () => {
    const { deps, spawner } = setup();
    const launched = await launchReplay(deps, 'demo', {
      timing: RECORDED_TIMING,
      isHeadless: false,
    });
    expect(launched.recording).toBe(RECORDING);
    expect(spawner.children[0]?.request).toStrictEqual({
      command: '/usr/bin/node',
      args: ['/library/demo/script.mjs'],
      cwd: '/pkg',
      env: {
        BROWSER_RECORDER_EXECUTABLE_PATH: '/fixture/Brave Browser',
        BROWSER_RECORDER_USER_DATA_DIR:
          '/fixture/app-data/profiles/brave/managed',
        BROWSER_RECORDER_BROWSER_ARGS: '[]',
        BROWSER_RECORDER_REAL_KEYCHAIN: '',
        BROWSER_RECORDER_RUN_DIR: '',
        BROWSER_RECORDER_ASK_DIALOGS: '',
        BROWSER_RECORDER_INPUTS: '{}',
        BROWSER_RECORDER_TIMING: 'recorded',
        BROWSER_RECORDER_HUMAN_DELAY: '',
        DEBUG: '',
        DEBUG_FILE: '',
      },
    });
  });

  it('passes human timing, headless and the seed of the parent environment', async () => {
    const { deps, spawner } = setup({
      parentEnv: { BROWSER_RECORDER_SEED: '7' },
    });
    await launchReplay(deps, 'demo', {
      timing: humanTiming({ minMs: 10, maxMs: 20 }),
      isHeadless: true,
    });
    expect(spawner.children[0]?.request.env).toMatchObject({
      BROWSER_RECORDER_TIMING: 'human',
      BROWSER_RECORDER_HUMAN_DELAY: '10-20',
      BROWSER_RECORDER_SEED: '7',
      BROWSER_RECORDER_HEADLESS: '1',
    });
  });

  it('passes managed retry controls only to an opted-in replay', async () => {
    const managed = setup();
    await launchReplay(managed.deps, 'demo', {
      timing: humanTiming(),
      isHeadless: false,
      managedRepeat: {
        maxRepeatBodies: 15,
        minimumRepeatIntervalMs: 60_000,
      },
    });
    expect(managed.spawner.children[0]?.request.env).toMatchObject({
      BROWSER_RECORDER_MCP_MAX_REPEAT_BODIES: '15',
      BROWSER_RECORDER_MCP_MIN_REPEAT_INTERVAL_MS: '60000',
      BROWSER_RECORDER_MCP_PAUSE_ON_MATCH: '1',
    });

    const ordinary = setup();
    await launchReplay(ordinary.deps, 'demo', {
      timing: RECORDED_TIMING,
      isHeadless: false,
    });
    expect(ordinary.spawner.children[0]?.request.env).not.toHaveProperty(
      'BROWSER_RECORDER_MCP_MAX_REPEAT_BODIES',
    );
  });

  it('lets the script ask for a dialog answer only when the caller says so', async () => {
    const asking = setup();
    await launchReplay(asking.deps, 'demo', {
      timing: RECORDED_TIMING,
      isHeadless: false,
      canAskDialogs: true,
    });
    const silent = setup();
    await launchReplay(silent.deps, 'demo', {
      timing: RECORDED_TIMING,
      isHeadless: false,
    });
    expect(
      asking.spawner.children[0]?.request.env['BROWSER_RECORDER_ASK_DIALOGS'],
    ).toBe('1');
    expect(
      silent.spawner.children[0]?.request.env['BROWSER_RECORDER_ASK_DIALOGS'],
    ).toBe('');
  });

  describe('inputs', () => {
    const fromInput = {
      name: 'from',
      type: 'date',
      isRequired: false,
      default: { kind: 'relative', days: 1 },
    } as const;
    const withInputs = (inputs: Recording['inputs']): Recording => ({
      ...RECORDING,
      ...(inputs === undefined ? {} : { inputs }),
    });

    it('runs on the defaults when nothing is supplied, on the pinned day', async () => {
      const { deps, spawner } = setup({
        recording: withInputs([fromInput]),
        parentEnv: { BROWSER_RECORDER_TODAY: '2027-01-14' },
      });
      await launchReplay(deps, 'demo', {
        timing: RECORDED_TIMING,
        isHeadless: false,
      });
      const env = spawner.children[0]?.request.env ?? {};
      expect(env['BROWSER_RECORDER_INPUTS']).toBe('{"from":"2027-01-15"}');
      expect(env).not.toHaveProperty('BROWSER_RECORDER_TODAY');
    });

    it('hands over supplied values with the day they were read on', async () => {
      const { deps, spawner } = setup({ recording: withInputs([fromInput]) });
      await launchReplay(deps, 'demo', {
        timing: RECORDED_TIMING,
        isHeadless: false,
        inputs: { values: { from: '2027-02-01' }, today: '2027-01-20' },
      });
      expect(spawner.children[0]?.request.env).toMatchObject({
        BROWSER_RECORDER_INPUTS: '{"from":"2027-02-01"}',
        BROWSER_RECORDER_TODAY: '2027-01-20',
      });
    });

    it('refuses a required input nobody supplied, before anything starts', async () => {
      const { deps, spawner } = setup({
        recording: withInputs([
          { name: 'pin', type: 'string', isRequired: true },
        ]),
      });
      await expect(
        launchReplay(deps, 'demo', {
          timing: RECORDED_TIMING,
          isHeadless: false,
        }),
      ).rejects.toThrow(
        'Input "pin" is required. Run it with browser-recorder replay demo --input-file -.',
      );
      expect(spawner.children).toHaveLength(0);
    });
  });

  it('reports no drift in human mode', async () => {
    const { deps, spawner } = setup();
    const launched = await launchReplay(deps, 'demo', {
      timing: humanTiming(),
      isHeadless: false,
    });
    const seen: (number | null)[] = [];
    launched.live.subscribe((progress) => {
      seen.push(progress.steps[1]?.driftMs ?? null);
    });
    spawner.children[0]?.stdout('::step 1 900\n');
    expect(seen).toStrictEqual([null]);
  });

  it('hands back the warnings of the plan', async () => {
    const { deps } = setup({
      plan: {
        warnings: ['Brave is not installed here: replaying on Chromium.'],
      },
    });
    const launched = await launchReplay(deps, 'demo', {
      timing: RECORDED_TIMING,
      isHeadless: false,
    });
    expect(launched.warnings).toStrictEqual([
      'Brave is not installed here: replaying on Chromium.',
    ]);
  });

  it('releases the profile once after the replay finished, and resolves released', async () => {
    const { deps, spawner, release } = setup();
    const launched = await launchReplay(deps, 'demo', {
      timing: RECORDED_TIMING,
      isHeadless: false,
    });
    expect(release).not.toHaveBeenCalled();
    spawner.children[0]?.exit(0);
    await launched.released;
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('never fails because releasing the profile failed', async () => {
    const release = vi.fn(() => Promise.reject(new Error('busy')));
    const { deps, spawner } = setup({ plan: { release } });
    const launched = await launchReplay(deps, 'demo', {
      timing: RECORDED_TIMING,
      isHeadless: false,
    });
    spawner.children[0]?.exit(1);
    await expect(launched.released).resolves.toBeUndefined();
  });

  it('names the manual install command when Chromium is missing and nothing was installed', async () => {
    const { deps, spawner } = setup({
      planFailure: new Error(
        'Chromium (bundled) is not installed on this machine.',
      ),
      isInstalled: false,
    });
    await expect(
      launchReplay(deps, 'demo', {
        timing: RECORDED_TIMING,
        isHeadless: false,
      }),
    ).rejects.toThrow(
      /Chromium \(bundled\) is not installed on this machine\.\n.*npm exec -y --package=patchright@1.63.0 -- patchright install chromium/u,
    );
    expect(spawner.children).toHaveLength(0);
  });

  describe('when the plan targets the bundled Chromium', () => {
    const bundledPlan = { choice: BUNDLED_CHOICE, target: BUNDLED_TARGET };

    it('rejects before spawning, with the manual install command, when it is not installed', async () => {
      const { deps, spawner, release } = setup({
        plan: bundledPlan,
        isInstalled: false,
      });
      await expect(
        launchReplay(deps, 'demo', {
          timing: RECORDED_TIMING,
          isHeadless: false,
        }),
      ).rejects.toThrow(
        /Chromium \(bundled\) is not installed on this machine\.\n.*npm exec -y --package=patchright@1.63.0 -- patchright install chromium/u,
      );
      expect(spawner.children).toHaveLength(0);
      expect(release).toHaveBeenCalledTimes(1);
    });

    it('still releases the plan when the release itself fails', async () => {
      const release = vi.fn(() => Promise.reject(new Error('busy')));
      const { deps } = setup({
        plan: { ...bundledPlan, release },
        isInstalled: false,
      });
      await expect(
        launchReplay(deps, 'demo', {
          timing: RECORDED_TIMING,
          isHeadless: false,
        }),
      ).rejects.toThrow(
        /npm exec -y --package=patchright@1.63.0 -- patchright install chromium/u,
      );
    });

    it('spawns when it is installed', async () => {
      const { deps, spawner } = setup({ plan: bundledPlan, isInstalled: true });
      await launchReplay(deps, 'demo', {
        timing: RECORDED_TIMING,
        isHeadless: false,
      });
      expect(spawner.children).toHaveLength(1);
    });
  });

  it('does not require the bundled Chromium to replay on an installed browser', async () => {
    const { deps, spawner } = setup({ isInstalled: false });
    await launchReplay(deps, 'demo', {
      timing: RECORDED_TIMING,
      isHeadless: false,
    });
    expect(spawner.children).toHaveLength(1);
  });

  it('rethrows any other launch failure untouched', async () => {
    const { deps } = setup({
      planFailure: new Error('The profile is in use.'),
      isInstalled: true,
    });
    await expect(
      launchReplay(deps, 'demo', {
        timing: RECORDED_TIMING,
        isHeadless: false,
      }),
    ).rejects.toThrow(/^The profile is in use\.$/u);
  });
});

describe('src/composition/launch-replay.ts with a client certificate', () => {
  const handoff = {
    label: 'Work cert',
    pfxBase64: 'UEZY',
    passphrase: 'hunter2-secret',
    origins: ['https://a.example'],
    extraCaCertificates: [],
  };
  const assigned = recordingOf(RECORDING.events, {
    slug: 'demo',
    browser: BRAVE_CHOICE,
    certificate: { id: 'c1', origins: ['https://a.example'] },
  });

  function assignedSetup(handoffFor: ClientCertificateSource['handoffFor']) {
    const base = setup();
    const calls: string[] = [];
    const deps: ReplayLaunchDeps = {
      ...base.deps,
      library: {
        regenerateScript: () => {
          calls.push('regenerate');
          return Promise.resolve(assigned);
        },
      },
      planner: {
        forReplay: (choice) => {
          calls.push('plan');
          return base.deps.planner.forReplay(choice);
        },
      },
      certificates: {
        handoffFor: (recording) => {
          calls.push('unlock');
          return handoffFor(recording);
        },
      },
    };
    return { ...base, deps, calls };
  }

  const options = { timing: RECORDED_TIMING, isHeadless: false };

  it('regenerates, unlocks, plans and spawns with the hand-off on stdin', async () => {
    const { deps, spawner, calls } = assignedSetup(() =>
      Promise.resolve({ handoff, warnings: [] }),
    );
    await launchReplay(deps, 'demo', options);
    expect(calls).toStrictEqual(['regenerate', 'unlock', 'plan']);
    expect(spawner.children).toHaveLength(1);
    expect(spawner.children[0]?.request.args).toStrictEqual([
      '--openssl-legacy-provider',
      '/library/demo/script.mjs',
    ]);
    expect(spawner.children[0]?.stdin[0]).toContain('"version":1');
    expect(JSON.stringify(spawner.children[0]?.request)).not.toContain(
      handoff.passphrase,
    );
  });

  it('leaves the legacy provider flag out when the build cannot use it', async () => {
    const { deps, spawner } = assignedSetup(() =>
      Promise.resolve({ handoff, warnings: [] }),
    );
    await launchReplay(
      { ...deps, replay: { ...deps.replay, legacyProviderArgs: [] } },
      'demo',
      options,
    );
    expect(spawner.children[0]?.request.args).toStrictEqual([
      '/library/demo/script.mjs',
    ]);
  });

  it('adds the certificate warnings after the plan warnings', async () => {
    const base = assignedSetup(() =>
      Promise.resolve({
        handoff,
        warnings: ['The certificate "Work cert" expires in 10 days.'],
      }),
    );
    const deps: ReplayLaunchDeps = {
      ...base.deps,
      planner: {
        forReplay: async (choice) => ({
          ...(await base.deps.planner.forReplay(choice)),
          warnings: ['Plan caution.'],
        }),
      },
    };
    const launched = await launchReplay(deps, 'demo', options);
    expect(launched.warnings).toStrictEqual([
      'Plan caution.',
      'The certificate "Work cert" expires in 10 days.',
    ]);
  });

  it('spawns nothing and never plans when the certificate cannot be used', async () => {
    const { deps, spawner, calls, release } = assignedSetup(() =>
      Promise.reject(
        new Error('The certificate "Work cert" expired on 2026-11-30.'),
      ),
    );
    await expect(launchReplay(deps, 'demo', options)).rejects.toThrow(
      /expired/u,
    );
    expect(spawner.children).toHaveLength(0);
    expect(calls).not.toContain('plan');
    expect(release).not.toHaveBeenCalled();
  });

  it('recovers once the failing certificate is replaced', async () => {
    let isFixed = false;
    const { deps, spawner } = assignedSetup(() =>
      isFixed
        ? Promise.resolve({ handoff, warnings: [] })
        : Promise.reject(new Error('missing')),
    );
    await expect(launchReplay(deps, 'demo', options)).rejects.toThrow(
      'missing',
    );
    isFixed = true;
    await launchReplay(deps, 'demo', options);
    expect(spawner.children).toHaveLength(1);
  });

  it('shows a server rejection as a failed step and leaves the recording alone', async () => {
    const { deps, spawner } = assignedSetup(() =>
      Promise.resolve({ handoff, warnings: [] }),
    );
    const before = JSON.stringify(assigned);
    const launched = await launchReplay(deps, 'demo', options);
    spawner.children[0]?.stdout('::step 1 5\n');
    spawner.children[0]?.stdout(
      '::error 1 net::ERR_BAD_SSL_CLIENT_AUTH_CERT\n',
    );
    spawner.children[0]?.exit(1);
    const progress = await launched.live.finished;
    expect(progress.status).toBe('failed');
    expect(progress.lastStepIndex).toBe(1);
    expect(progress.errorMessage).toContain('ERR_BAD_SSL_CLIENT_AUTH_CERT');
    expect(JSON.stringify(launched.recording)).toBe(before);
  });
});
