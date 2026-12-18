import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';

import {
  createRecordingEdits,
  type EditRequest,
  type Prepared,
} from '../../../src/script-library/application/recording-edits.ts';
import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { BASIC_RECORDING } from '../../support/golden-recordings.ts';
import { MemoryRepository } from '../../support/logging-recording-repository.ts';
import { MemoryHistory } from '../../support/edit-fakes.ts';
import {
  parseHistoryEntry,
  type HistoryEntry,
} from '../../../src/script-library/domain/history-entry.ts';

const SLUG = 'golden';
const START = Date.parse('2026-12-09T10:00:00.000Z');
const STEP_MS = 60_000;

const hashOf = (recording: Recording): string =>
  createHash('sha256')
    .update(JSON.stringify(recording))
    .digest('hex')
    .slice(0, 16);

async function setup() {
  const repository = new MemoryRepository();
  const history = new MemoryHistory();
  let ticks = 0;
  const now = () => new Date(START + STEP_MS * (ticks += 1));
  const renderScript = (recording: Recording) =>
    `// ${String(recording.events.length)} steps\n`;
  const library = createLibraryService({ repository, renderScript, now });
  await library.save(BASIC_RECORDING);
  const edits = createRecordingEdits({
    repository,
    history,
    renderScript,
    now,
    revisionOf: hashOf,
    hiderOf: () => (text: string) => text,
  });
  const current = async () => library.load(SLUG);
  const revision = async () => hashOf(await current());
  return { repository, history, edits, library, current, revision };
}

const ready = (
  events: unknown,
  over: Partial<Extract<Prepared, { kind: 'ready' }>> = {},
): Prepared => ({
  kind: 'ready',
  events,
  inputs: undefined,
  warnings: [],
  ...over,
});

const request = (
  revision: string,
  prepared: Prepared | ((c: Recording) => Prepared),
): EditRequest => ({
  slug: SLUG,
  revision,
  prepare: typeof prepared === 'function' ? prepared : () => prepared,
});

const ME = { client: 'claude-code', note: 'adapt' };
const WITHOUT_LAST = BASIC_RECORDING.events.slice(0, -1);

describe('src/script-library/application/recording-edits.ts', () => {
  describe('check', () => {
    it('reports a valid proposal with its diff and writes nothing', async () => {
      const { edits, repository, history, revision } = await setup();
      const rev = await revision();
      repository.writeLog.length = 0;

      const outcome = await edits.check(request(rev, ready(WITHOUT_LAST)));

      expect(outcome).toMatchObject({ kind: 'valid', revision: rev });
      expect(outcome.kind === 'valid' ? outcome.diff.lines : []).toHaveLength(
        1,
      );
      expect(repository.writeLog).toStrictEqual([]);
      expect(history.entries.size).toBe(0);
    });

    it('answers stale with the current revision', async () => {
      const { edits, revision } = await setup();

      await expect(
        edits.check(request('0000000000000000', ready(WITHOUT_LAST))),
      ).resolves.toStrictEqual({ kind: 'stale', revision: await revision() });
    });

    it('lists the strict problems with their paths', async () => {
      const { edits, revision } = await setup();
      const events = [{ ...BASIC_RECORDING.events[1], script: 'x' }];

      const outcome = await edits.check(
        request(await revision(), ready(events)),
      );

      expect(outcome).toMatchObject({
        kind: 'invalid',
        problems: [{ path: 'events[0].script' }],
      });
    });

    it('lists a loader problem the strict check lets through', async () => {
      const { edits, revision } = await setup();
      const events = [
        ...WITHOUT_LAST,
        {
          kind: 'goto',
          offsetMs: 9000,
          pageId: 'page1',
          url: { kind: 'input', name: 'ghost' },
        },
      ];

      const outcome = await edits.check(
        request(await revision(), ready(events)),
      );

      expect(outcome.kind).toBe('invalid');
    });

    it('passes the caller problems and warnings through', async () => {
      const { edits, revision } = await setup();
      const prepared: Prepared = {
        kind: 'invalid',
        problems: [{ path: 'events[3].value', message: 'is unknown' }],
        warnings: ['w'],
      };

      await expect(
        edits.check(request(await revision(), prepared)),
      ).resolves.toMatchObject({
        kind: 'invalid',
        problems: [{ path: 'events[3].value' }],
        warnings: ['w'],
      });
    });

    it('hands the version on disk to the caller', async () => {
      const { edits, revision, current } = await setup();
      let seen: Recording | null = null;

      await edits.check(
        request(await revision(), (found) => {
          seen = found;
          return ready(WITHOUT_LAST);
        }),
      );

      expect(seen).toStrictEqual(await current());
    });
  });

  describe('replace', () => {
    it('writes the steps, keeps other fields and records the previous version', async () => {
      const { edits, repository, history, current, revision } = await setup();
      const before = await current();
      const rev = await revision();

      const outcome = await edits.replace(
        request(rev, ready(WITHOUT_LAST)),
        ME,
      );

      const after = await current();
      expect(after.events).toStrictEqual(WITHOUT_LAST);
      expect(after).toMatchObject({
        name: before.name,
        browser: before.browser,
        startUrl: before.startUrl,
      });
      expect(outcome).toMatchObject({
        kind: 'updated',
        revision: hashOf(after),
      });
      expect(repository.files.get(SLUG)?.scriptMjs).toBe(
        `// ${String(WITHOUT_LAST.length)} steps\n`,
      );
      const [stored] = await history.list(SLUG);
      expect(stored.entry).toMatchObject({
        tool: 'update',
        client: 'claude-code',
        note: 'adapt',
        fromRevision: rev,
        toRevision: hashOf(after),
        changed: 1,
        before: { events: before.events, durationMs: before.durationMs },
      });
    });

    it('pairs steps by their index hints and keeps no hint in the file', async () => {
      const { edits, history, current, revision } = await setup();
      const hinted = BASIC_RECORDING.events.map((step, index) => ({
        ...step,
        index,
      }));
      const edited = hinted.map((step) =>
        step.kind === 'reload'
          ? { ...step, offsetMs: step.offsetMs + 1 }
          : step,
      );

      await edits.replace(request(await revision(), ready(edited)), ME);

      expect(JSON.stringify((await current()).events)).not.toContain('"index"');
      const [stored] = await history.list(SLUG);
      expect(stored.entry.diff).toHaveLength(1);
      expect(stored.entry.diff[0]).toMatch(/^~ /u);
    });

    it('raises the duration when a step passes it', async () => {
      const { edits, current, revision } = await setup();
      const late = { kind: 'reload', offsetMs: 20_000, pageId: 'page1' };

      await edits.replace(
        request(await revision(), ready([...WITHOUT_LAST, late])),
        ME,
      );

      expect((await current()).durationMs).toBe(20_000);
    });

    it('refuses a stale revision and writes nothing', async () => {
      const { edits, repository, history } = await setup();
      repository.writeLog.length = 0;

      const outcome = await edits.replace(
        request('0000000000000000', ready(WITHOUT_LAST)),
        ME,
      );

      expect(outcome.kind).toBe('stale');
      expect(repository.writeLog).toStrictEqual([]);
      expect(history.entries.size).toBe(0);
    });

    it('refuses an invalid proposal and writes nothing', async () => {
      const { edits, repository, history, revision } = await setup();
      repository.writeLog.length = 0;

      const outcome = await edits.replace(
        request(await revision(), ready('nope')),
        ME,
      );

      expect(outcome.kind).toBe('invalid');
      expect(repository.writeLog).toStrictEqual([]);
      expect(history.entries.size).toBe(0);
    });

    it('runs the whole sequence under one lock', async () => {
      const { edits, repository, revision } = await setup();
      const rev = await revision();
      repository.lockLog.length = 0;

      await edits.replace(request(rev, ready(WITHOUT_LAST)), ME);

      expect(repository.lockLog).toStrictEqual([
        `lock ${SLUG}`,
        `read ${SLUG}`,
        `write ${SLUG}`,
        `unlock ${SLUG}`,
      ]);
    });

    it('writes nothing when the lock cannot be taken', async () => {
      const { edits, repository, history, revision } = await setup();
      const rev = await revision();
      repository.lockFailure = new Error('locked by another process');

      await expect(
        edits.replace(request(rev, ready(WITHOUT_LAST)), ME),
      ).rejects.toThrow('locked');
      expect(history.entries.size).toBe(0);
    });
  });

  describe('undo', () => {
    it('puts back the steps before the clients newest change', async () => {
      const { edits, current, revision } = await setup();
      const before = await current();
      await edits.replace(request(await revision(), ready(WITHOUT_LAST)), ME);

      const outcome = await edits.undo(SLUG, 'claude-code');

      expect(outcome.kind).toBe('undone');
      expect((await current()).events).toStrictEqual(before.events);
    });

    it('walks back one change at a time', async () => {
      const { edits, current, revision } = await setup();
      const original = await current();
      await edits.replace(request(await revision(), ready(WITHOUT_LAST)), ME);
      const second = WITHOUT_LAST.slice(0, -1);
      await edits.replace(request(await revision(), ready(second)), ME);

      await edits.undo(SLUG, 'claude-code');
      expect((await current()).events).toStrictEqual(WITHOUT_LAST);
      await edits.undo(SLUG, 'claude-code');

      expect((await current()).events).toStrictEqual(original.events);
      await expect(edits.undo(SLUG, 'claude-code')).resolves.toStrictEqual({
        kind: 'refused',
        reason: 'nothing-to-undo',
      });
    });

    it('records the undo and names the entry it undid', async () => {
      const { edits, history, revision } = await setup();
      await edits.replace(request(await revision(), ready(WITHOUT_LAST)), ME);
      const [update] = await history.list(SLUG);

      await edits.undo(SLUG, 'claude-code');

      const [undo] = await history.list(SLUG);
      expect(undo.entry).toMatchObject({ tool: 'undo', undoes: update.file });
    });

    it('refuses when a save outside the history happened after the change', async () => {
      const { edits, library, current, revision } = await setup();
      await edits.replace(request(await revision(), ready(WITHOUT_LAST)), ME);
      await library.save({ ...(await current()), name: 'Owner edit' });

      await expect(edits.undo(SLUG, 'claude-code')).resolves.toStrictEqual({
        kind: 'refused',
        reason: 'changed-since',
      });
      expect((await current()).events).toStrictEqual(WITHOUT_LAST);
    });

    it('refuses to undo another clients change', async () => {
      const { edits, revision } = await setup();
      await edits.replace(request(await revision(), ready(WITHOUT_LAST)), ME);

      await expect(edits.undo(SLUG, 'cursor')).resolves.toStrictEqual({
        kind: 'refused',
        reason: 'not-yours',
      });
    });

    it('refuses when there is nothing to undo', async () => {
      const { edits } = await setup();

      await expect(edits.undo(SLUG, 'claude-code')).resolves.toStrictEqual({
        kind: 'refused',
        reason: 'nothing-to-undo',
      });
    });
  });

  describe('restore', () => {
    it('puts back the version before an entry and keeps a later rename', async () => {
      const { edits, history, library, revision } = await setup();
      const original = (await library.load(SLUG)).events;
      await edits.replace(request(await revision(), ready(WITHOUT_LAST)), ME);
      await library.save({ ...(await library.load(SLUG)), name: 'Renamed' });
      const [update] = await history.list(SLUG);

      await edits.restore(SLUG, update.file);

      const restored = await library.load(SLUG);
      expect(restored.events).toStrictEqual(original);
      expect(restored.name).toBe('Renamed');
    });

    it('adds a restore entry made by the TUI, which can be restored too', async () => {
      const { edits, history, library, revision } = await setup();
      await edits.replace(request(await revision(), ready(WITHOUT_LAST)), ME);
      const [update] = await history.list(SLUG);
      await edits.restore(SLUG, update.file);
      const [restore] = await history.list(SLUG);

      expect(restore.entry).toMatchObject({ tool: 'restore', client: 'TUI' });
      await edits.restore(SLUG, restore.file);

      expect((await library.load(SLUG)).events).toStrictEqual(WITHOUT_LAST);
    });

    it('refuses an entry that is gone', async () => {
      const { edits } = await setup();

      await expect(edits.restore(SLUG, 'gone.json')).rejects.toThrow(
        /no longer in the history/u,
      );
    });

    it('refuses a damaged version and writes nothing', async () => {
      const { edits, history, repository } = await setup();
      await history.add(SLUG, {
        version: 1,
        at: '2026-12-09T09:00:00.000Z',
        client: 'x',
        tool: 'update',
        fromRevision: 'a',
        toRevision: 'b',
        note: '',
        changed: 0,
        diff: [],
        before: {
          events: [{ kind: 'run-script' }] as never,
          inputs: [],
          durationMs: 0,
        },
      });
      const [broken] = await history.list(SLUG);
      repository.writeLog.length = 0;

      await expect(edits.restore(SLUG, broken.file)).rejects.toThrow(
        /cannot be put back/u,
      );
      expect(repository.writeLog).toStrictEqual([]);
    });
  });

  describe('changes', () => {
    it('lists the entries of every recording newest first, up to the limit', async () => {
      const { edits, library, revision } = await setup();
      await edits.replace(request(await revision(), ready(WITHOUT_LAST)), ME);
      await library.save({
        ...BASIC_RECORDING,
        slug: 'second',
        name: 'Second',
      });
      const second = hashOf(await library.load('second'));
      await edits.replace(
        {
          slug: 'second',
          revision: second,
          prepare: () => ready(WITHOUT_LAST),
        },
        { client: 'cursor', note: '' },
      );

      const rows = await edits.changes(10);

      expect(rows.map((row) => [row.slug, row.client])).toStrictEqual([
        ['second', 'cursor'],
        ['golden', 'claude-code'],
      ]);
      await expect(edits.changes(1)).resolves.toHaveLength(1);
    });
  });
});

const ENTRY: HistoryEntry = {
  version: 1,
  at: '2026-12-09T10:21:04.120Z',
  client: 'claude-code',
  tool: 'update',
  fromRevision: '9f2c4e1a7b3d5e60',
  toRevision: '51aa0c9e33d2b7f4',
  note: 'Look for slots',
  changed: 3,
  diff: ['+ 2 reload'],
  before: { events: [], inputs: [], durationMs: 9400 },
};

describe('src/script-library/domain/history-entry.ts', () => {
  it('reads an entry as written', () => {
    expect(parseHistoryEntry(JSON.parse(JSON.stringify(ENTRY)))).toStrictEqual(
      ENTRY,
    );
  });

  it('keeps the name of the entry an undo undid', () => {
    const undo = { ...ENTRY, tool: 'undo', undoes: 'a-001.json' };
    expect(parseHistoryEntry(undo)).toMatchObject({ undoes: 'a-001.json' });
  });

  it.each([
    ['not an object', 'x'],
    ['a newer version', { ...ENTRY, version: 2 }],
    ['an unknown tool', { ...ENTRY, tool: 'delete' }],
    ['a missing time', { ...ENTRY, at: undefined }],
    ['a diff of numbers', { ...ENTRY, diff: [1] }],
    [
      'events that are not a list',
      { ...ENTRY, before: { ...ENTRY.before, events: 1 } },
    ],
    [
      'a non-numeric duration',
      { ...ENTRY, before: { ...ENTRY.before, durationMs: 'x' } },
    ],
    ['no before', { ...ENTRY, before: null }],
    ['a negative count', { ...ENTRY, changed: -1 }],
  ])('reads %s as damaged', (_name, raw) => {
    expect(parseHistoryEntry(raw)).toBeNull();
  });
});
