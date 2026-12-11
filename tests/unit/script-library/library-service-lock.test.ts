import { describe, expect, it } from 'vitest';

import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { MemoryRepository } from '../../support/logging-recording-repository.ts';

const NOW = new Date('2026-03-04T05:06:07.000Z');
const SLUG = 'golden';

async function setup() {
  const repository = new MemoryRepository();
  const service = createLibraryService({
    repository,
    renderScript: (recording: Recording) => `// ${recording.slug}\n`,
    now: () => NOW,
  });
  await service.save(BASIC_RECORDING);
  repository.lockLog.length = 0;
  return { repository, service };
}

describe('src/script-library/application/library-service.ts locking', () => {
  it('holds the lock around a save', async () => {
    const { repository, service } = await setup();

    await service.save(BASIC_RECORDING);

    expect(repository.lockLog).toStrictEqual([
      `lock ${SLUG}`,
      `write ${SLUG}`,
      `unlock ${SLUG}`,
    ]);
  });

  it('runs the content check of saveSteps and its write under one lock', async () => {
    const { repository, service } = await setup();
    const opened = await service.openForEdit(SLUG);
    repository.lockLog.length = 0;

    await service.saveSteps(opened, {
      events: BASIC_RECORDING.events,
      durationMs: BASIC_RECORDING.durationMs,
    });

    expect(repository.lockLog).toStrictEqual([
      `lock ${SLUG}`,
      `read ${SLUG}`,
      `write ${SLUG}`,
      `unlock ${SLUG}`,
    ]);
  });

  it('locks a browser change, a certificate change and a regeneration', async () => {
    const { repository, service } = await setup();

    await service.changeBrowser(SLUG, BASIC_RECORDING.browser);
    await service.assignCertificate(SLUG, null);
    await service.regenerateScript(SLUG);

    const locks = repository.lockLog.filter((entry) =>
      entry.startsWith('lock'),
    );
    expect(locks).toHaveLength(3);
    expect(
      repository.lockLog.filter((entry) => entry.startsWith('unlock')),
    ).toHaveLength(3);
  });

  it('writes the renamed recording under the lock of its new folder', async () => {
    const { repository, service } = await setup();

    await service.rename(SLUG, 'Renamed');

    expect(repository.lockLog).toContain('lock renamed');
    expect(repository.lockLog.indexOf('write renamed')).toBeGreaterThan(
      repository.lockLog.indexOf('lock renamed'),
    );
  });

  it('writes nothing when the lock cannot be taken', async () => {
    const { repository, service } = await setup();
    const opened = await service.openForEdit(SLUG);
    repository.lockLog.length = 0;
    repository.lockFailure = new Error('locked by another process');

    await expect(
      service.saveSteps(opened, {
        events: BASIC_RECORDING.events,
        durationMs: 1,
      }),
    ).rejects.toThrow('locked by another process');
    await expect(service.save(BASIC_RECORDING)).rejects.toThrow('locked');

    expect(repository.lockLog).toStrictEqual([]);
  });
});
