import { describe, expect, it } from 'vitest';

import { createRunLogService } from '../../../src/replay-run-log/application/run-log-service.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { setup, NOW } from '../../support/app-services-rig.ts';
import { BUNDLED_CHOICE } from '../../support/browser-fixtures.ts';
import { createMemoryRunLogStore } from '../../support/memory-run-log-store.ts';
import { clickPayload, domSignal } from '../../support/session-signals.ts';

const SIGINT_EXIT_CODE = 130;

describe('src/composition/create-app-services.ts when the process is cut short', () => {
  it('waits for the replay log, written late, before the save resolves', async () => {
    const store = createMemoryRunLogStore();
    const write = store.writeRunJson.bind(store);
    store.writeRunJson = async (slug, name, json) => {
      await new Promise<void>((resolve) => setImmediate(resolve));
      await write(slug, name, json);
    };
    const rig = setup({
      runLog: createRunLogService({ store, now: () => NOW }),
    });
    const recording = await rig.services.recording.start({
      name: 'Replayed',
      startUrl: null,
      browser: BUNDLED_CHOICE,
    });
    rig.clock.advance(1000);
    rig.launcher.sessions[0]?.emit(domSignal(rig.clock.now(), clickPayload()));
    await recording.stop();
    await rig.services.replay.start('replayed', RECORDED_TIMING);

    const persisted = rig.services.persistActiveRecording();
    rig.spawner.children[0]?.exit(SIGINT_EXIT_CODE);
    await persisted;

    const [written] = [...store.files.values()];
    expect(JSON.parse(written)).toMatchObject({ outcome: 'cancelled' });
  });
});
