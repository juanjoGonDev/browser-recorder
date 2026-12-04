import { describe, expect, it, vi } from 'vitest';
import { BUNDLED_CHOICE } from '../../support/browser-fixtures.ts';
import { createFakeServerTrust } from '../../support/fake-server-trust.ts';
import {
  setup,
  START_MS,
  type AppServicesRig,
} from '../../support/app-services-rig.ts';

const START_URL = 'https://a.test/start';

/** A rig whose launcher notes every launch in the server trust event log. */
async function rigWith(result: readonly string[] = ['PEM-ONE']) {
  const serverTrust = createFakeServerTrust({ result });
  const rig = setup({ isHeadless: true, serverTrust });
  const original = rig.launcher.launch.bind(rig.launcher);
  vi.spyOn(rig.launcher, 'launch').mockImplementation((options) => {
    serverTrust.events.push('launch');
    return original(options);
  });
  const id = await rig.importCertificate('valid');
  return { rig, serverTrust, id };
}

function startWith(rig: AppServicesRig, id: string | null) {
  return rig.services.recording.start({
    name: 'Demo',
    startUrl: START_URL,
    browser: BUNDLED_CHOICE,
    ...(id === null
      ? {}
      : { certificate: { id, origins: ['https://a.test'] } }),
  });
}

describe('src/composition/recording-launch.ts server trust', () => {
  it('trusts the completed chains after completion and before the browser launches', async () => {
    const { rig, serverTrust, id } = await rigWith(['PEM-ONE']);
    await startWith(rig, id);
    expect(serverTrust.events).toEqual(['complete', 'trust', 'launch']);
    expect(serverTrust.trustCalls).toEqual([['PEM-ONE']]);
  });

  it('still sets the list when nothing was completed, so system roots count', async () => {
    const { rig, serverTrust, id } = await rigWith([]);
    await startWith(rig, id);
    expect(serverTrust.trustCalls).toEqual([[]]);
  });

  it('never completes or trusts a recording without a certificate', async () => {
    const { rig, serverTrust } = await rigWith();
    await startWith(rig, null);
    expect(serverTrust.events).toEqual(['launch']);
  });

  it('writes nothing of the completion to any saved file', async () => {
    const { rig, id } = await rigWith(['PEM-ONE-MARKER']);
    const live = await startWith(rig, id);
    await live.stop();
    const files = [...rig.repository.files.values()];
    const recording = JSON.parse(files[0]?.recordingJson ?? '{}') as {
      certificate?: { id: string };
    };
    expect(recording.certificate?.id).toBe(id);
    expect(JSON.stringify(files)).not.toContain('PEM-ONE-MARKER');
  });

  it('restores the list once when the recording is stopped', async () => {
    const { rig, serverTrust, id } = await rigWith();
    const live = await startWith(rig, id);
    expect(serverTrust.restoreCount()).toBe(0);
    await live.stop();
    expect(serverTrust.restoreCount()).toBe(1);
  });

  it('restores the list once when the recording is discarded', async () => {
    const { rig, serverTrust, id } = await rigWith();
    const live = await startWith(rig, id);
    await live.discard();
    expect(serverTrust.restoreCount()).toBe(1);
  });

  it('restores the list once when the user closes the browser', async () => {
    const { rig, serverTrust, id } = await rigWith();
    const live = await startWith(rig, id);
    rig.launcher.sessions[0]?.emit({
      kind: 'browser-closed',
      receivedAt: START_MS + 5,
      pageId: 'page1',
    });
    await vi.waitFor(() => {
      expect(serverTrust.restoreCount()).toBe(1);
    });
    await live.stop();
    expect(serverTrust.restoreCount()).toBe(1);
  });

  it('restores the list when the launch fails after the list was set', async () => {
    const { rig, serverTrust, id } = await rigWith();
    vi.spyOn(rig.launcher, 'launch').mockRejectedValue(new Error('no browser'));
    await expect(startWith(rig, id)).rejects.toThrow('no browser');
    expect(serverTrust.trustCalls).toHaveLength(1);
    expect(serverTrust.restoreCount()).toBe(1);
  });

  it('calls no restore when the launch fails before the list was set', async () => {
    const { rig, serverTrust, id } = await rigWith();
    rig.profiles.failNextPrepare(new Error('no profile'));
    await expect(startWith(rig, id)).rejects.toThrow();
    expect(serverTrust.trustCalls).toEqual([]);
    expect(serverTrust.restoreCount()).toBe(0);
  });
});
