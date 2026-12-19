import { describe, expect, it, vi } from 'vitest';

import { ProfileInUseError } from '../../../src/browser-profiles/domain/profile-errors.ts';
import {
  RECORDED_TIMING,
  humanTiming,
} from '../../../src/shared/domain/replay-timing.ts';
import type { ReplayView } from '../../../src/tui/domain/app-views.ts';
import {
  type Overrides,
  NODE_PATH,
  PACKAGE_ROOT,
  PROFILE_DIR,
  setup,
} from '../../support/app-services-rig.ts';
import {
  BRAVE_CHOICE,
  BUNDLED_CHOICE,
} from '../../support/browser-fixtures.ts';
import {
  BRAVE_INSTALLED,
  BUNDLED_INSTALLED,
} from '../../support/composition-fakes.ts';
import { clickPayload, domSignal } from '../../support/session-signals.ts';

describe('src/composition/create-app-services.ts replay', () => {
  async function recorded(overrides: Overrides = {}) {
    const rig = setup(overrides);
    const live = await rig.services.recording.start({
      name: 'Replayed',
      startUrl: null,
      browser: BUNDLED_CHOICE,
    });
    rig.clock.advance(1000);
    rig.launcher.sessions[0]?.emit(domSignal(rig.clock.now(), clickPayload()));
    rig.clock.advance(1000);
    rig.launcher.sessions[0]?.emit(domSignal(rig.clock.now(), clickPayload()));
    await live.stop();
    return rig;
  }

  it('spawns node on the script of the recording, without a shell', async () => {
    const { services, spawner } = await recorded({ isHeadless: true });
    await services.replay.start('replayed', RECORDED_TIMING);
    expect(spawner.children[0]?.request).toEqual({
      command: NODE_PATH,
      args: ['/library/replayed/script.mjs'],
      cwd: PACKAGE_ROOT,
      env: {
        BROWSER_RECORDER_EXECUTABLE_PATH: '',
        BROWSER_RECORDER_USER_DATA_DIR: PROFILE_DIR,
        BROWSER_RECORDER_BROWSER_ARGS: '[]',
        BROWSER_RECORDER_REAL_KEYCHAIN: '',
        BROWSER_RECORDER_RUN_DIR: '',
        BROWSER_RECORDER_HEADLESS: '1',
        BROWSER_RECORDER_TIMING: 'recorded',
        BROWSER_RECORDER_HUMAN_DELAY: '',
        BROWSER_RECORDER_INPUTS: '{}',
        BROWSER_RECORDER_ASK_DIALOGS: '1',
        DEBUG: '',
        DEBUG_FILE: '',
      },
    });
  });

  it('hands the values the prompt resolved to the script, with their day', async () => {
    const { services, spawner } = await recorded({ isHeadless: true });
    await services.replay.start('replayed', RECORDED_TIMING, {
      values: { from: '2027-01-16' },
      today: '2027-01-15',
    });
    const env = spawner.children[0]?.request.env ?? {};
    expect(env['BROWSER_RECORDER_INPUTS']).toBe('{"from":"2027-01-16"}');
    expect(env['BROWSER_RECORDER_TODAY']).toBe('2027-01-15');
  });

  it('tells the day a replay reads relative dates on', async () => {
    const { services } = await recorded();
    expect(services.replay.today()).toMatch(/^\d{4}-\d{2}-\d{2}$/u);
  });

  it('reports step drift as the script prints its markers', async () => {
    const { services, spawner } = await recorded();
    const live = await services.replay.start('replayed', RECORDED_TIMING);
    const views: ReplayView[] = [];
    live.subscribe((view) => views.push(view));
    spawner.children[0]?.stdout('::step 0 1005\n::step 1 2090\n');
    expect(views.at(-1)).toEqual({
      status: 'running',
      steps: [
        { index: 0, status: 'done', driftMs: 5, iteration: null, pick: null },
        {
          index: 1,
          status: 'running',
          driftMs: 90,
          iteration: null,
          pick: null,
        },
      ],
      errorMessage: null,
      notFound: null,
      warnings: [],
      runDirectory: null,
      pendingDialog: null,
    });
  });

  it('paces the script by the timing the view asks for and reports no drift', async () => {
    const { services, spawner } = await recorded();
    const live = await services.replay.start(
      'replayed',
      humanTiming({ minMs: 10, maxMs: 20 }),
    );
    const views: ReplayView[] = [];
    live.subscribe((view) => views.push(view));
    spawner.children[0]?.stdout('::step 1 2090\n');
    expect(spawner.children[0]?.request.env).toMatchObject({
      BROWSER_RECORDER_TIMING: 'human',
      BROWSER_RECORDER_HUMAN_DELAY: '10-20',
    });
    expect(views.at(-1)?.steps[1]).toStrictEqual({
      index: 1,
      status: 'running',
      driftMs: null,
      iteration: null,
      pick: null,
    });
  });

  it('finishes as succeeded when the script exits cleanly', async () => {
    const { services, spawner } = await recorded();
    const live = await services.replay.start('replayed', RECORDED_TIMING);
    spawner.children[0]?.stdout(
      '::step 0 1000\n::step 1 2000\n::warn "Stopped waiting"\n::done 2001\n',
    );
    spawner.children[0]?.exit(0);
    await expect(live.finished).resolves.toMatchObject({
      status: 'succeeded',
      errorMessage: null,
      warnings: ['Stopped waiting'],
    });
  });

  it('finishes as failed with the script error', async () => {
    const { services, spawner } = await recorded();
    const live = await services.replay.start('replayed', RECORDED_TIMING);
    spawner.children[0]?.stdout('::error 1 "locator not found"\n');
    spawner.children[0]?.exit(1);
    await expect(live.finished).resolves.toMatchObject({
      status: 'failed',
      errorMessage: 'locator not found',
    });
  });

  it('asks the script to abort when cancelled', async () => {
    const { services, spawner } = await recorded();
    const live = await services.replay.start('replayed', RECORDED_TIMING);
    const cancelled = live.cancel();
    expect(spawner.children[0]?.stdin).toEqual(['abort\n']);
    spawner.children[0]?.exit(130);
    await cancelled;
    await expect(live.finished).resolves.toMatchObject({
      status: 'cancelled',
    });
  });

  it('cancels the live replay when the process is cut short', async () => {
    const { services, spawner } = await recorded();
    const live = await services.replay.start('replayed', RECORDED_TIMING);
    const persisted = services.persistActiveRecording();
    expect(spawner.children[0]?.stdin).toEqual(['abort\n']);
    spawner.children[0]?.exit(130);
    await persisted;
    await expect(live.finished).resolves.toMatchObject({
      status: 'cancelled',
    });
  });

  it('leaves a replay that already ended alone when the process is cut short', async () => {
    const { services, spawner } = await recorded();
    const live = await services.replay.start('replayed', RECORDED_TIMING);
    spawner.children[0]?.exit(0);
    await live.finished;
    await services.persistActiveRecording();
    expect(spawner.children[0]?.stdin).toEqual([]);
  });

  it('spawns nothing when the process is cut short with no replay', async () => {
    const { services, spawner } = setup();
    await services.persistActiveRecording();
    expect(spawner.children).toHaveLength(0);
  });

  it('sets the four browser variables for the stored browser', async () => {
    const rig = setup({
      installed: [BRAVE_INSTALLED, BUNDLED_INSTALLED],
      isHeadless: true,
    });
    rig.profiles.nextPrepared = { userDataDir: '/fixture/brave/managed' };
    const live = await rig.services.recording.start({
      name: 'Stored',
      startUrl: null,
      browser: BRAVE_CHOICE,
    });
    await live.stop();
    await rig.services.replay.start('stored', RECORDED_TIMING);
    expect(rig.spawner.children[0]?.request.env).toEqual({
      BROWSER_RECORDER_EXECUTABLE_PATH: '/fixture/Brave Browser',
      BROWSER_RECORDER_USER_DATA_DIR: '/fixture/brave/managed',
      BROWSER_RECORDER_BROWSER_ARGS: '[]',
      BROWSER_RECORDER_REAL_KEYCHAIN: '',
      BROWSER_RECORDER_RUN_DIR: '',
      BROWSER_RECORDER_HEADLESS: '1',
      BROWSER_RECORDER_TIMING: 'recorded',
      BROWSER_RECORDER_HUMAN_DELAY: '',
      BROWSER_RECORDER_INPUTS: '{}',
      BROWSER_RECORDER_ASK_DIALOGS: '1',
      DEBUG: '',
      DEBUG_FILE: '',
    });
  });

  it('regenerates the script before every replay', async () => {
    const { services, repository, spawner } = await recorded();
    repository.files.set('replayed', {
      recordingJson: repository.files.get('replayed')?.recordingJson ?? '',
      scriptMjs: "import 'playwright';",
    });
    await services.replay.start('replayed', RECORDED_TIMING);
    expect(repository.files.get('replayed')?.scriptMjs).toContain('patchright');
    expect(repository.files.get('replayed')?.scriptMjs).not.toContain(
      "'playwright'",
    );
    expect(spawner.children).toHaveLength(1);
  });

  it('warns on the live replay when the recorded browser is missing', async () => {
    const rig = setup({
      installed: [BRAVE_INSTALLED, BUNDLED_INSTALLED],
    });
    const live = await rig.services.recording.start({
      name: 'Was brave',
      startUrl: null,
      browser: BRAVE_CHOICE,
    });
    await live.stop();
    const withoutBrave = setup({ installed: [BUNDLED_INSTALLED] });
    withoutBrave.repository.files.set(
      'was-brave',
      rig.repository.files.get('was-brave') ?? {
        recordingJson: '',
        scriptMjs: '',
      },
    );
    const replay = await withoutBrave.services.replay.start(
      'was-brave',
      RECORDED_TIMING,
    );
    expect(replay.warnings).toEqual([
      'Brave is not installed here: replaying on the bundled Chromium instead.',
    ]);
    expect(withoutBrave.spawner.children[0]?.request.env).toMatchObject({
      BROWSER_RECORDER_EXECUTABLE_PATH: '',
    });
  });

  it('releases the profile once the replay has ended', async () => {
    const rig = setup({ installed: [BRAVE_INSTALLED, BUNDLED_INSTALLED] });
    const live = await rig.services.recording.start({
      name: 'Releasing',
      startUrl: null,
      browser: BRAVE_CHOICE,
    });
    await live.stop();
    const before = rig.profiles.releases();
    const replay = await rig.services.replay.start(
      'releasing',
      RECORDED_TIMING,
    );
    expect(rig.profiles.releases()).toBe(before);
    rig.spawner.children[0]?.exit(0);
    await replay.finished;
    await vi.waitFor(() => {
      expect(rig.profiles.releases()).toBe(before + 1);
    });
  });

  it('rejects a locked profile with a message and spawns nothing', async () => {
    const rig = setup({ installed: [BRAVE_INSTALLED, BUNDLED_INSTALLED] });
    const live = await rig.services.recording.start({
      name: 'Busy',
      startUrl: null,
      browser: BRAVE_CHOICE,
    });
    await live.stop();
    rig.profiles.failNextPrepare(new ProfileInUseError('brave', '/x'));
    await expect(
      rig.services.replay.start('busy', RECORDED_TIMING),
    ).rejects.toThrow(/Brave profile is in use/);
    expect(rig.spawner.children).toEqual([]);
  });

  it('rejects an unknown recording with a readable error', async () => {
    const { services } = setup();
    await expect(
      services.replay.start('missing', RECORDED_TIMING),
    ).rejects.toThrow();
  });
});
