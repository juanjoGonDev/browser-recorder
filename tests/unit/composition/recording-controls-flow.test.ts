import { describe, expect, it } from 'vitest';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { BUNDLED_CHOICE } from '../../support/browser-fixtures.ts';
import { collect, setup, START_MS } from '../../support/app-services-rig.ts';
import {
  clickPayload,
  domSignal,
  navigationSignal,
} from '../../support/session-signals.ts';

const START_URL = 'https://a.test/start';
const SECOND_URL = 'https://a.test/second';

function savedRecording(rig: ReturnType<typeof setup>): Recording {
  const [file] = [...rig.repository.files.values()];
  return JSON.parse(file.recordingJson) as Recording;
}

async function begin() {
  const rig = setup({ isHeadless: true });
  const live = await rig.services.recording.start({
    name: 'Demo',
    startUrl: START_URL,
    browser: BUNDLED_CHOICE,
  });
  return { rig, live, updates: collect(live) };
}

describe('recording controls end to end', () => {
  it('records, pauses, resumes, restarts and saves only the new take', async () => {
    const rig = setup({ isHeadless: true });
    const live = await rig.services.recording.start({
      name: 'Demo',
      startUrl: START_URL,
      browser: BUNDLED_CHOICE,
    });
    const updates = collect(live);
    const lastKinds = () =>
      (updates.at(-1)?.events ?? []).map((event) => event.kind);
    const first = rig.launcher.sessions[0];
    rig.clock.advance(1000);
    first.emit(domSignal(START_MS + 1000, clickPayload()));
    rig.clock.advance(1000);
    live.pause();
    first.emit(navigationSignal(START_MS + 3000, SECOND_URL));
    expect(updates.at(-1)?.isPaused).toBe(true);
    expect(lastKinds()).toEqual(['click']);
    rig.clock.advance(5000);
    await live.resume();
    expect(updates.at(-1)?.isPaused).toBe(false);
    expect(lastKinds()).toEqual(['click', 'goto']);
    await live.restart();
    expect(lastKinds()).toEqual([]);
    expect(savedRecording(rig).events).toEqual([]);
    expect(rig.profiles.requests).toHaveLength(2);
    const second = rig.launcher.sessions[1];
    rig.clock.advance(2000);
    second.emit(domSignal(START_MS + 9000, clickPayload()));
    await live.stop();
    const recording = savedRecording(rig);
    expect(recording.events.map((event) => event.kind)).toEqual(['click']);
    expect(recording.name).toBe('Demo');
    expect(recording.durationMs).toBe(2000);
    expect(rig.profiles.releases()).toBe(2);
  });
  it('retries a failed restart without asking again and keeps the setup', async () => {
    const { rig, live, updates } = await begin();
    live.pause();
    rig.launcher.failNextLaunch(new Error('profile locked'));
    await expect(live.restart()).rejects.toThrow('profile locked');
    expect(rig.launcher.sessions).toHaveLength(1);
    await live.restart();
    expect(rig.launcher.sessions).toHaveLength(2);
    expect(rig.profiles.requests).toHaveLength(3);
    expect(updates.at(-1)?.isPaused).toBe(false);
    await live.stop();
    expect(savedRecording(rig).name).toBe('Demo');
    expect(rig.profiles.releases()).toBe(3);
  });

  it('reports a crashed page on the update view and keeps the events', async () => {
    const { rig, live, updates } = await begin();
    rig.clock.advance(500);
    rig.launcher.sessions[0].emit(domSignal(START_MS + 500, clickPayload()));
    rig.launcher.sessions[0].emit({ kind: 'page-crashed', pageId: 'page1' });
    expect(updates.at(-1)?.hasCrashedPage).toBe(true);
    expect(updates.at(-1)?.events).toHaveLength(1);
    await live.stop();
  });
});
