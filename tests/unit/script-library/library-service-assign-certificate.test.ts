import { describe, expect, it } from 'vitest';

import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import {
  BASIC_RECORDING,
  recordingOf,
} from '../../support/golden-recordings.ts';
import { MemoryRepository } from '../../support/logging-recording-repository.ts';

const NOW = new Date('2026-03-04T05:06:07.000Z');
const BRAVE = {
  browserId: 'brave',
  profileMode: 'managed',
  sourceProfile: null,
} as const;

function setup(): {
  repository: MemoryRepository;
  service: ReturnType<typeof createLibraryService>;
} {
  const repository = new MemoryRepository();
  const service = createLibraryService({
    repository,
    renderScript: (recording: Recording) =>
      `// ${recording.slug} ${recording.certificate?.id ?? 'no certificate'}\n`,
    now: () => NOW,
  });
  return { repository, service };
}

function manyOrigins(count: number): string[] {
  return Array.from(
    { length: count },
    (_unused, index) => `https://h${String(index)}.test`,
  );
}

describe('createLibraryService', () => {
  describe('assignCertificate', () => {
    it('stores the assignment and keeps everything else', async () => {
      const { repository, service } = setup();
      await service.save(BASIC_RECORDING);
      await service.assignCertificate('golden', {
        id: 'c1',
        origins: ['https://a.test'],
      });
      const loaded = await service.load('golden');
      expect(loaded.certificate).toEqual({
        id: 'c1',
        origins: ['https://a.test'],
      });
      expect(loaded).toMatchObject({
        name: BASIC_RECORDING.name,
        slug: BASIC_RECORDING.slug,
        startUrl: BASIC_RECORDING.startUrl,
        createdAt: BASIC_RECORDING.createdAt,
        browser: BASIC_RECORDING.browser,
        events: BASIC_RECORDING.events,
      });
      expect(repository.files.get('golden')?.scriptMjs).toBe('// golden c1\n');
    });

    it('normalizes and de-duplicates before writing', async () => {
      const { service } = setup();
      await service.save(BASIC_RECORDING);
      await service.assignCertificate('golden', {
        id: 'c1',
        origins: ['HTTPS://A.test:443/path?q=1#f', 'https://a.test'],
      });
      expect((await service.load('golden')).certificate?.origins).toEqual([
        'https://a.test',
      ]);
    });

    it.each([
      ['an http origin', ['http://a.test']],
      ['an invalid origin', ['not a url']],
      ['a wildcard origin', ['https://*.corp.test']],
      ['no origins', []],
      ['33 origins', manyOrigins(33)],
    ])('refuses %s without writing', async (_title, origins) => {
      const { repository, service } = setup();
      await service.save(BASIC_RECORDING);
      const before = repository.files.get('golden');
      await expect(
        service.assignCertificate('golden', { id: 'c1', origins }),
      ).rejects.toThrow(/origin/iu);
      expect(repository.files.get('golden')).toEqual(before);
    });

    it('accepts 32 distinct origins', async () => {
      const { service } = setup();
      await service.save(BASIC_RECORDING);
      await service.assignCertificate('golden', {
        id: 'c1',
        origins: manyOrigins(32),
      });
      expect((await service.load('golden')).certificate?.origins).toHaveLength(
        32,
      );
    });

    it('unassigns with null and regenerates the script', async () => {
      const { repository, service } = setup();
      await service.save({
        ...BASIC_RECORDING,
        certificate: { id: 'c1', origins: ['https://a.test'] },
      });
      await service.assignCertificate('golden', null);
      expect((await service.load('golden')).certificate).toBeUndefined();
      expect(repository.files.get('golden')?.recordingJson).not.toContain(
        'certificate',
      );
      expect(repository.files.get('golden')?.scriptMjs).toBe(
        '// golden no certificate\n',
      );
    });

    it('fails for an unknown slug and writes nothing', async () => {
      const { repository, service } = setup();
      await expect(
        service.assignCertificate('ghost', {
          id: 'c1',
          origins: ['https://a.test'],
        }),
      ).rejects.toThrow();
      expect(repository.files.has('ghost')).toBe(false);
    });

    it('runs one after the other with a concurrent rename', async () => {
      const { service } = setup();
      await service.save(BASIC_RECORDING);
      await Promise.all([
        service.assignCertificate('golden', {
          id: 'c1',
          origins: ['https://a.test'],
        }),
        service.rename('golden', 'Renamed'),
      ]);
      const loaded = await service.load('renamed');
      expect(loaded.name).toBe('Renamed');
      expect(loaded.certificate?.id).toBe('c1');
    });

    it('is kept by rename and by changeBrowser', async () => {
      const { service } = setup();
      await service.save(
        recordingOf([], {
          certificate: { id: 'c1', origins: ['https://a.test'] },
        }),
      );
      await service.changeBrowser('golden', BRAVE);
      const renamed = await service.rename('golden', 'Other name');
      expect(renamed.certificate).toEqual({
        id: 'c1',
        origins: ['https://a.test'],
      });
      expect((await service.load('other-name')).browser).toEqual(BRAVE);
    });

    it('writes to the folder the recording was read from when its JSON slug differs', async () => {
      const { repository, service } = setup();
      await repository.write('moved', {
        recordingJson: JSON.stringify(BASIC_RECORDING),
        scriptMjs: '',
      });
      await service.assignCertificate('moved', {
        id: 'c1',
        origins: ['https://a.test'],
      });
      expect([...repository.files.keys()]).toEqual(['moved']);
      expect((await service.load('moved')).certificate?.id).toBe('c1');
    });
  });
});
