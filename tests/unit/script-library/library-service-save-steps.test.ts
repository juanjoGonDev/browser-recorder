import { describe, expect, it } from 'vitest';

import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import {
  BASIC_RECORDING,
  recordingOf,
} from '../../support/golden-recordings.ts';
import { MemoryRepository } from '../../support/logging-recording-repository.ts';

const SAVED_AT = new Date('2026-03-04T05:06:07.000Z');
const EDITED_AT = new Date('2026-03-04T05:09:00.000Z');

function setup() {
  const repository = new MemoryRepository();
  let now = SAVED_AT;
  const service = createLibraryService({
    repository,
    renderScript: (recording: Recording) =>
      `// ${String(recording.events.length)} steps, ${recording.events.map((event) => event.kind).join(' ')}\n`,
    now: () => now,
  });
  const advance = (to: Date): void => {
    now = to;
  };
  return { repository, service, advance };
}

const THREE_STEPS = recordingOf([
  { kind: 'goto', offsetMs: 0, pageId: 'page1', url: 'https://example.com/' },
  { kind: 'reload', offsetMs: 1000, pageId: 'page1' },
  { kind: 'go-back', offsetMs: 3000, pageId: 'page1' },
]);

async function opened(
  service: ReturnType<typeof setup>['service'],
  recording: Recording,
): Promise<Recording> {
  await service.save(recording);
  return await service.load(recording.slug);
}

describe('src/script-library/application/library-service.ts saveSteps', () => {
  it('writes the edited steps and duration and keeps every other field', async () => {
    const { repository, service, advance } = setup();
    const base = await opened(service, { ...THREE_STEPS, name: 'Kept name' });
    advance(EDITED_AT);
    const events = THREE_STEPS.events.filter((_, index) => index !== 1);
    const saved = await service.saveSteps(base, { events, durationMs: 3500 });
    const reloaded = await service.load('golden');
    expect(reloaded.events).toEqual(events);
    expect(reloaded.durationMs).toBe(3500);
    expect(reloaded).toMatchObject({
      name: 'Kept name',
      slug: base.slug,
      createdAt: base.createdAt,
      browser: base.browser,
      updatedAt: EDITED_AT.toISOString(),
    });
    expect(saved).toEqual(reloaded);
    expect(repository.files.get('golden')?.scriptMjs).toBe(
      '// 2 steps, goto go-back\n',
    );
  });

  it('refuses a recording that changed on disk and writes nothing', async () => {
    const { repository, service } = setup();
    const base = await opened(service, THREE_STEPS);
    const handEdited = JSON.parse(
      repository.files.get('golden')?.recordingJson ?? '{}',
    ) as Recording;
    // A hand edit keeps `updatedAt`, so only the content can tell.
    repository.files.set('golden', {
      recordingJson: JSON.stringify({ ...handEdited, durationMs: 1 }),
      scriptMjs: 'hand',
    });
    const before = [...repository.writeLog];
    await expect(
      service.saveSteps(base, { events: [], durationMs: 0 }),
    ).rejects.toThrow('The recording changed on disk since it was opened.');
    expect(repository.writeLog).toEqual(before);
    expect(repository.files.get('golden')?.scriptMjs).toBe('hand');
  });

  it('refuses steps the loader rejects and writes nothing', async () => {
    const { repository, service } = setup();
    const base = await opened(service, THREE_STEPS);
    const broken = [
      { kind: 'reload', offsetMs: 5 },
    ] as unknown as Recording['events'];
    const before = [...repository.writeLog];
    await expect(
      service.saveSteps(base, { events: broken, durationMs: 10 }),
    ).rejects.toThrow(
      'events[0] must be an event with kind, offsetMs and pageId',
    );
    expect(repository.writeLog).toEqual(before);
  });

  it('refuses steps the script cannot render and writes nothing', async () => {
    const repository = new MemoryRepository();
    const service = createLibraryService({
      repository,
      renderScript: () => {
        throw new Error('Unsupported event type "teleport" at index 0');
      },
      now: () => SAVED_AT,
    });
    repository.files.set('golden', {
      recordingJson: JSON.stringify(BASIC_RECORDING),
      scriptMjs: 'old',
    });
    const base = await service.load('golden');
    await expect(
      service.saveSteps(base, { events: base.events, durationMs: 9 }),
    ).rejects.toThrow('Unsupported event type');
    expect(repository.files.get('golden')?.scriptMjs).toBe('old');
  });

  it('saves again from the recording the previous save returned', async () => {
    const { service, advance } = setup();
    const base = await opened(service, THREE_STEPS);
    advance(EDITED_AT);
    const first = await service.saveSteps(base, {
      events: base.events.slice(1),
      durationMs: 3000,
    });
    const second = await service.saveSteps(first, {
      events: first.events.slice(1),
      durationMs: 3000,
    });
    expect(second.events.map((event) => event.kind)).toEqual(['go-back']);
    await expect(
      service.saveSteps(base, { events: [], durationMs: 0 }),
    ).rejects.toThrow('changed on disk');
  });
});
