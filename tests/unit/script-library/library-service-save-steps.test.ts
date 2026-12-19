import { describe, expect, it } from 'vitest';

import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import type { RecordingFiles } from '../../../src/script-library/application/ports/recording-repository.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import type { InputDeclaration } from '../../../src/shared/domain/recording-inputs.ts';
import type { RecordingEvent } from '../../../src/shared/domain/recording-event.ts';
import {
  BASIC_RECORDING,
  recordingOf,
} from '../../support/golden-recordings.ts';
import { MemoryRepository } from '../../support/logging-recording-repository.ts';
import { visibleIf } from '../../support/tui-fixtures.ts';

const SAVED_AT = new Date('2026-03-04T05:06:07.000Z');
const EDITED_AT = new Date('2026-03-04T05:09:00.000Z');
const FOLDER = 'golden';

/** Writes `recording.json` and then fails, as when `script.mjs` cannot be. */
class HalfWritingRepository extends MemoryRepository {
  shouldFailScript = false;

  override async write(slug: string, files: RecordingFiles): Promise<void> {
    if (!this.shouldFailScript) {
      await super.write(slug, files);
      return;
    }
    this.shouldFailScript = false;
    const previous = this.files.get(slug);
    this.files.set(slug, { ...files, scriptMjs: previous?.scriptMjs ?? '' });
    throw new Error('script.mjs could not be written');
  }
}

function setup(repository = new MemoryRepository()) {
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

function store(
  repository: MemoryRepository,
  folder: string,
  content: object,
): void {
  repository.files.set(folder, {
    recordingJson: JSON.stringify(content, null, 2),
    scriptMjs: 'old',
  });
}

function onDisk(repository: MemoryRepository, folder = FOLDER): unknown {
  return JSON.parse(repository.files.get(folder)?.recordingJson ?? '{}');
}

describe('src/script-library/application/library-service.ts saveSteps', () => {
  it('writes the edited steps and duration and keeps every other field', async () => {
    const { repository, service, advance } = setup();
    store(repository, FOLDER, { ...THREE_STEPS, name: 'Kept name' });
    const opened = await service.openForEdit(FOLDER);
    advance(EDITED_AT);
    const events = THREE_STEPS.events.filter((_, index) => index !== 1);
    const saved = await service.saveSteps(opened, {
      events,
      durationMs: 3500,
    });
    const reloaded = await service.load(FOLDER);
    expect(reloaded.events).toEqual(events);
    expect(reloaded.durationMs).toBe(3500);
    expect(reloaded).toMatchObject({
      name: 'Kept name',
      slug: THREE_STEPS.slug,
      createdAt: THREE_STEPS.createdAt,
      browser: THREE_STEPS.browser,
      updatedAt: EDITED_AT.toISOString(),
    });
    expect(saved.recording).toEqual(reloaded);
    expect(saved.folder).toBe(FOLDER);
    expect(repository.files.get(FOLDER)?.scriptMjs).toBe(
      '// 2 steps, goto go-back\n',
    );
  });

  it('writes version 3 with a condition and version 2 again without one', async () => {
    const { repository, service } = setup();
    store(repository, FOLDER, THREE_STEPS);
    const opened = await service.openForEdit(FOLDER);
    const [first, ...rest] = THREE_STEPS.events as [
      RecordingEvent,
      ...RecordingEvent[],
    ];
    const wrapped = [visibleIf(0, [first]), ...rest];
    const saved = await service.saveSteps(opened, {
      events: wrapped,
      durationMs: THREE_STEPS.durationMs,
    });
    expect(onDisk(repository)).toMatchObject({
      schemaVersion: 3,
      events: wrapped,
    });
    await service.saveSteps(saved, {
      events: THREE_STEPS.events,
      durationMs: THREE_STEPS.durationMs,
    });
    expect(onDisk(repository)).toMatchObject({ schemaVersion: 2 });
  });

  it('writes the declared inputs and drops them again when none are left', async () => {
    const { repository, service } = setup();
    store(repository, FOLDER, THREE_STEPS);
    const opened = await service.openForEdit(FOLDER);
    const from: InputDeclaration = {
      name: 'from',
      type: 'date',
      isRequired: false,
      default: { kind: 'relative', days: 1 },
    };
    const saved = await service.saveSteps(opened, {
      events: THREE_STEPS.events,
      durationMs: THREE_STEPS.durationMs,
      inputs: [from],
    });
    expect(onDisk(repository)).toMatchObject({
      schemaVersion: 3,
      inputs: [from],
    });
    await service.saveSteps(saved, {
      events: THREE_STEPS.events,
      durationMs: THREE_STEPS.durationMs,
      inputs: [],
    });
    expect(onDisk(repository)).not.toHaveProperty('inputs');
    expect(onDisk(repository)).toMatchObject({ schemaVersion: 2 });
  });

  it('saves to the folder it opened, whatever slug the file names', async () => {
    const { repository, service } = setup();
    store(repository, 'golden', THREE_STEPS);
    store(repository, 'golden-copy', THREE_STEPS);
    const opened = await service.openForEdit('golden-copy');
    expect(opened.folder).toBe('golden-copy');
    const saved = await service.saveSteps(opened, {
      events: [],
      durationMs: 0,
    });
    expect(onDisk(repository, 'golden-copy')).toMatchObject({ events: [] });
    expect(onDisk(repository, 'golden')).toEqual(
      JSON.parse(JSON.stringify(THREE_STEPS)),
    );
    expect(saved.folder).toBe('golden-copy');
    await expect(
      service.saveSteps(saved, { events: [], durationMs: 5 }),
    ).resolves.toMatchObject({ folder: 'golden-copy' });
  });

  it('refuses a recording that changed on disk and writes nothing', async () => {
    const { repository, service } = setup();
    store(repository, FOLDER, THREE_STEPS);
    const opened = await service.openForEdit(FOLDER);
    // A hand edit keeps `updatedAt`, so only the content can tell.
    store(repository, FOLDER, { ...THREE_STEPS, durationMs: 1 });
    await expect(
      service.saveSteps(opened, { events: [], durationMs: 0 }),
    ).rejects.toThrow('The recording changed on disk since it was opened.');
    expect(repository.writeLog).toEqual([]);
    expect(repository.files.get(FOLDER)?.scriptMjs).toBe('old');
  });

  it('refuses a hand edit to a field the loader does not know', async () => {
    const { repository, service } = setup();
    store(repository, FOLDER, THREE_STEPS);
    const opened = await service.openForEdit(FOLDER);
    store(repository, FOLDER, { ...THREE_STEPS, note: 'keep me' });
    await expect(
      service.saveSteps(opened, { events: [], durationMs: 0 }),
    ).rejects.toThrow('changed on disk');
    expect(onDisk(repository)).toMatchObject({ note: 'keep me' });
  });

  it('refuses steps the loader rejects and writes nothing', async () => {
    const { repository, service } = setup();
    store(repository, FOLDER, THREE_STEPS);
    const opened = await service.openForEdit(FOLDER);
    const broken = [
      { kind: 'reload', offsetMs: 5 },
    ] as unknown as Recording['events'];
    await expect(
      service.saveSteps(opened, { events: broken, durationMs: 10 }),
    ).rejects.toThrow(
      'events[0] must be an event with kind, offsetMs and pageId',
    );
    expect(repository.writeLog).toEqual([]);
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
    store(repository, FOLDER, BASIC_RECORDING);
    const opened = await service.openForEdit(FOLDER);
    await expect(
      service.saveSteps(opened, {
        events: opened.recording.events,
        durationMs: 9,
      }),
    ).rejects.toThrow('Unsupported event type');
    expect(repository.files.get(FOLDER)?.scriptMjs).toBe('old');
  });

  it('saves again from what the previous save returned, not from a stale base', async () => {
    const { repository, service, advance } = setup();
    store(repository, FOLDER, THREE_STEPS);
    const opened = await service.openForEdit(FOLDER);
    advance(EDITED_AT);
    const first = await service.saveSteps(opened, {
      events: opened.recording.events.slice(1),
      durationMs: 3000,
    });
    const second = await service.saveSteps(first, {
      events: first.recording.events.slice(1),
      durationMs: 3000,
    });
    expect(second.recording.events.map((event) => event.kind)).toEqual([
      'go-back',
    ]);
    await expect(
      service.saveSteps(opened, { events: [], durationMs: 0 }),
    ).rejects.toThrow('changed on disk');
  });

  it('retries a save whose recording.json landed but script.mjs did not', async () => {
    const repository = new HalfWritingRepository();
    const { service, advance } = setup(repository);
    store(repository, FOLDER, THREE_STEPS);
    const opened = await service.openForEdit(FOLDER);
    const steps = {
      events: opened.recording.events.slice(1),
      durationMs: 3000,
    };
    repository.shouldFailScript = true;
    await expect(service.saveSteps(opened, steps)).rejects.toThrow(
      'script.mjs could not be written',
    );
    advance(EDITED_AT);
    const retried = await service.saveSteps(opened, steps);
    expect(retried.recording.events).toEqual(steps.events);
    expect(repository.files.get(FOLDER)?.scriptMjs).toBe(
      '// 2 steps, reload go-back\n',
    );
    await expect(
      service.saveSteps(opened, { events: [], durationMs: 0 }),
    ).rejects.toThrow('changed on disk');
  });

  it('keeps a field the loader does not read, in the file and in the revision', async () => {
    const { repository, service } = setup();
    store(repository, FOLDER, { ...THREE_STEPS, note: 'keep me' });
    const opened = await service.openForEdit(FOLDER);
    const saved = await service.saveSteps(opened, {
      events: opened.recording.events.slice(1),
      durationMs: 3000,
    });
    expect(onDisk(repository)).toMatchObject({ note: 'keep me' });
    expect(saved.revision).toBe((await service.openForEdit(FOLDER)).revision);
    await expect(
      service.saveSteps(saved, { events: [], durationMs: 0 }),
    ).resolves.toMatchObject({ folder: FOLDER });
    expect(onDisk(repository)).toMatchObject({ note: 'keep me' });
  });

  it('hands the committed state to the caller when only script.mjs failed', async () => {
    const repository = new HalfWritingRepository();
    const { service } = setup(repository);
    store(repository, FOLDER, { ...THREE_STEPS, note: 'keep me' });
    const opened = await service.openForEdit(FOLDER);
    const events = opened.recording.events.slice(1);
    repository.shouldFailScript = true;
    const failure = await service
      .saveSteps(opened, { events, durationMs: 3000 })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Error);
    const { committed } = failure as { committed: typeof opened };
    expect(committed.recording.events).toEqual(events);
    expect(committed.revision).toBe(
      (await service.openForEdit(FOLDER)).revision,
    );
    await expect(
      service.saveSteps(committed, { events, durationMs: 3000 }),
    ).resolves.toMatchObject({ folder: FOLDER });
    expect(repository.files.get(FOLDER)?.scriptMjs).toBe(
      '// 2 steps, reload go-back\n',
    );
  });

  it('carries no committed state when nothing was written', async () => {
    const repository = new MemoryRepository();
    const { service } = setup(repository);
    store(repository, FOLDER, THREE_STEPS);
    const opened = await service.openForEdit(FOLDER);
    store(repository, FOLDER, { ...THREE_STEPS, durationMs: 1 });
    const failure = await service
      .saveSteps(opened, { events: [], durationMs: 0 })
      .catch((error: unknown) => error);
    expect(failure).not.toHaveProperty('committed');
  });
});
