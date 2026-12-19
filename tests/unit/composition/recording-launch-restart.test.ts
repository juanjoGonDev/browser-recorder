import { describe, expect, it } from 'vitest';
import { BUNDLED_CHOICE } from '../../support/browser-fixtures.ts';
import { createFakeServerTrust } from '../../support/fake-server-trust.ts';
import { setup, START_MS } from '../../support/app-services-rig.ts';

const START_URL = 'https://a.test/start';

async function begin(isCertificate: boolean, platform = 'darwin') {
  const serverTrust = createFakeServerTrust({ result: ['PEM-ONE'] });
  const rig = setup({ isHeadless: true, serverTrust, platform });
  const id = isCertificate ? await rig.importCertificate('valid') : null;
  const live = await rig.services.recording.start({
    name: 'Demo',
    startUrl: START_URL,
    browser: BUNDLED_CHOICE,
    ...(id === null
      ? {}
      : { certificate: { id, origins: ['https://a.test'] } }),
  });
  return { rig, serverTrust, live };
}

describe('src/composition/recording-launch.ts restart', () => {
  it('plans a fresh profile for the restart and releases the first one', async () => {
    const { rig, live } = await begin(false);
    await live.restart();
    expect(rig.profiles.requests).toHaveLength(2);
    expect(rig.profiles.releases()).toBe(1);
    expect(rig.launcher.launches).toHaveLength(2);
  });

  it('releases every plan exactly once across two restarts and a stop', async () => {
    const { rig, live } = await begin(false);
    await live.restart();
    await live.restart();
    await live.stop();
    expect(rig.profiles.requests).toHaveLength(3);
    expect(rig.profiles.releases()).toBe(3);
  });

  it('trusts once and restores once across two restarts then stop', async () => {
    const { serverTrust, live } = await begin(true);
    await live.restart();
    await live.restart();
    expect(serverTrust.trustCalls).toHaveLength(1);
    expect(serverTrust.restoreCount()).toBe(0);
    await live.stop();
    expect(serverTrust.restoreCount()).toBe(1);
  });

  it('restores once and releases the last plan once on discard after a restart', async () => {
    const { rig, serverTrust, live } = await begin(true);
    await live.restart();
    await live.discard();
    expect(serverTrust.restoreCount()).toBe(1);
    expect(rig.profiles.releases()).toBe(2);
  });

  it('does the same when the browser closes by itself after a restart', async () => {
    const { rig, serverTrust, live } = await begin(true);
    await live.restart();
    rig.launcher.sessions[1]?.emit({
      kind: 'browser-closed',
      receivedAt: START_MS + 5,
      pageId: 'page1',
    });
    await live.stop();
    expect(serverTrust.restoreCount()).toBe(1);
    expect(rig.profiles.releases()).toBe(2);
  });

  it('restores once when the run ends from a failed restart', async () => {
    const { rig, serverTrust, live } = await begin(true);
    rig.launcher.failNextLaunch(new Error('profile locked'));
    await expect(live.restart()).rejects.toThrow('profile locked');
    expect(serverTrust.restoreCount()).toBe(0);
    await live.discard();
    expect(serverTrust.restoreCount()).toBe(1);
  });

  it('releases the plan of a failed restart by the final release, once', async () => {
    const { rig, live } = await begin(false);
    rig.launcher.failNextLaunch(new Error('boom'));
    await expect(live.restart()).rejects.toThrow('boom');
    await live.stop();
    expect(rig.profiles.requests).toHaveLength(2);
    expect(rig.profiles.releases()).toBe(2);
  });

  it('releases the failed plan by the next restart, then each plan once', async () => {
    const { rig, live } = await begin(false);
    rig.launcher.failNextLaunch(new Error('boom'));
    await expect(live.restart()).rejects.toThrow('boom');
    await live.restart();
    expect(rig.profiles.releases()).toBe(2);
    await live.stop();
    expect(rig.profiles.requests).toHaveLength(3);
    expect(rig.profiles.releases()).toBe(3);
  });

  it('keeps the failed run alive when the profile cannot be planned', async () => {
    const { rig, live } = await begin(false);
    rig.profiles.failNextPrepare(new Error('copy failed'));
    await expect(live.restart()).rejects.toThrow('copy failed');
    await live.restart();
    await live.stop();
    expect(rig.profiles.releases()).toBe(rig.profiles.requests.length - 1);
  });

  it('adds the platform hint to a failed restart', async () => {
    const { rig, live } = await begin(false, 'linux');
    rig.launcher.failNextLaunch(
      new Error('error while loading shared libraries: libnss3.so'),
    );
    await expect(live.restart()).rejects.toThrow('Chromium needs system');
    const other = await begin(false, 'darwin');
    other.rig.launcher.failNextLaunch(new Error('shared libraries: libnss3'));
    await expect(other.live.restart()).rejects.not.toThrow('Chromium needs');
  });
});
