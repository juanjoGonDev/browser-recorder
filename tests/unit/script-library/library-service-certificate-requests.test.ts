import { describe, expect, it } from 'vitest';

import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { MemoryRepository } from '../../support/logging-recording-repository.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';

const NOW = new Date('2026-03-04T05:06:07.000Z');
const REQUESTS = ['https://c.test', 'https://d.test:8443'];
const CHROME = {
  browserId: 'chrome',
  profileMode: 'managed',
  sourceProfile: null,
} as const;

function setup() {
  const repository = new MemoryRepository();
  const service = createLibraryService({
    repository,
    renderScript: generateScript,
    now: () => NOW,
  });
  return { repository, service };
}

function storedJson(repository: MemoryRepository, slug: string): string {
  return repository.files.get(slug)?.recordingJson ?? '';
}

describe('createLibraryService certificate requests', () => {
  describe('with requests', () => {
    const withRequests = recordingOf(BASIC_RECORDING.events, {
      certificateRequests: REQUESTS,
    });

    it('keeps them when the recording is renamed', async () => {
      const { service } = setup();
      await service.save(withRequests);
      const renamed = await service.rename('golden', 'Other name');
      expect(renamed.certificateRequests).toEqual(REQUESTS);
      expect((await service.load('other-name')).certificateRequests).toEqual(
        REQUESTS,
      );
    });

    it('keeps them when the browser changes', async () => {
      const { service } = setup();
      await service.save(withRequests);
      await service.changeBrowser('golden', CHROME);
      const loaded = await service.load('golden');
      expect(loaded.browser).toEqual(CHROME);
      expect(loaded.certificateRequests).toEqual(REQUESTS);
    });

    it('keeps them when a certificate is assigned, and does not merge them in', async () => {
      const { service } = setup();
      await service.save(withRequests);
      await service.assignCertificate('golden', {
        id: 'c1',
        origins: ['https://a.test'],
      });
      const loaded = await service.load('golden');
      expect(loaded.certificate).toEqual({
        id: 'c1',
        origins: ['https://a.test'],
      });
      expect(loaded.certificateRequests).toEqual(REQUESTS);
    });

    it('keeps them when the certificate is unassigned', async () => {
      const { service } = setup();
      await service.save(withRequests);
      await service.assignCertificate('golden', {
        id: 'c1',
        origins: ['https://a.test'],
      });
      await service.assignCertificate('golden', null);
      const loaded = await service.load('golden');
      expect('certificate' in loaded).toBe(false);
      expect(loaded.certificateRequests).toEqual(REQUESTS);
    });
  });

  describe('without requests', () => {
    it.each([
      [
        'rename',
        (service: ReturnType<typeof setup>['service']) =>
          service.rename('golden', 'Golden'),
      ],
      [
        'change browser',
        (service: ReturnType<typeof setup>['service']) =>
          service.changeBrowser('golden', BASIC_RECORDING.browser),
      ],
      [
        'assign',
        (service: ReturnType<typeof setup>['service']) =>
          service.assignCertificate('golden', {
            id: 'c1',
            origins: ['https://a.test'],
          }),
      ],
    ])('writes no certificateRequests key after %s', async (_label, act) => {
      const { repository, service } = setup();
      await service.save(BASIC_RECORDING);
      await act(service);
      expect(storedJson(repository, 'golden')).not.toContain(
        'certificateRequests',
      );
    });

    it('keeps the file byte-identical when nothing but the stamp changes', async () => {
      const { repository, service } = setup();
      await service.save(BASIC_RECORDING);
      await service.changeBrowser('golden', BASIC_RECORDING.browser);
      const expected = `${JSON.stringify(
        { ...BASIC_RECORDING, updatedAt: NOW.toISOString() },
        null,
        2,
      )}\n`;
      expect(storedJson(repository, 'golden')).toBe(expected);
    });
  });

  describe('scripts', () => {
    it('are byte-identical with and without requests', async () => {
      const { repository, service } = setup();
      await service.save(BASIC_RECORDING);
      const plainScript = repository.files.get('golden')?.scriptMjs;
      await service.save(
        recordingOf(BASIC_RECORDING.events, { certificateRequests: REQUESTS }),
      );
      expect(repository.files.get('golden')?.scriptMjs).toBe(plainScript);
      expect(plainScript).not.toBe('');
    });
  });
});
