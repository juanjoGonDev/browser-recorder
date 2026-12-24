import { describe, expect, it } from 'vitest';

import {
  createMcpEditor,
  createProductionMcpEditor,
  revisionOf,
} from '../../../src/composition/mcp-editing.ts';
import { hiderOf } from '../../../src/mcp-server/domain/masked-fields.ts';
import { viewRecording } from '../../../src/mcp-server/domain/recording-view.ts';
import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import { createFileSystemRecordingRepository } from '../../../src/script-library/adapters/file-system-recording-repository.ts';
import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import { createRecordingEdits } from '../../../src/script-library/application/recording-edits.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { assertStep, extractStep } from '../../support/result-steps.ts';
import { createScratchDir } from '../../support/scratch-root.ts';
import { MemoryRepository } from '../../support/logging-recording-repository.ts';
import { MemoryHistory } from '../../support/edit-fakes.ts';
import { loginRecording, SECRET } from '../../support/edit-fakes.ts';

const SLUG = 'golden';

function addedStep(
  events: readonly Record<string, unknown>[],
  step: object,
): Record<string, unknown> {
  const offsetMs =
    Math.max(0, ...events.map((event) => Number(event['offsetMs']))) + 1;
  return { ...step, offsetMs, index: events.length };
}
const ME = 'claude-code';

async function setup() {
  const repository = new MemoryRepository();
  const history = new MemoryHistory();
  let ticks = 0;
  const now = () => new Date(Date.UTC(2026, 11, 9, 10, 0, (ticks += 1)));
  const renderScript = (recording: Recording) =>
    `// ${String(recording.events.length)} steps\n`;
  const library = createLibraryService({ repository, renderScript, now });
  await library.save(loginRecording());
  const edits = createRecordingEdits({
    repository,
    history,
    renderScript,
    now,
    revisionOf,
    hiderOf,
  });
  const editor = createMcpEditor(edits);
  const view = async () => {
    const result = viewRecording(
      await library.load(SLUG),
      revisionOf(await library.load(SLUG)),
    );
    if (result.kind !== 'view') throw new Error('too large');
    return result.view;
  };
  return { repository, library, editor, view };
}

/** The proposal a client makes from the view: its steps edited. */
async function proposalFrom(
  view: () => ReturnType<Awaited<ReturnType<typeof setup>>['view']>,
  edit: (events: Record<string, unknown>[]) => unknown[],
) {
  const seen = await view();
  const events = seen.events as Record<string, unknown>[];
  return {
    revision: seen.revision,
    events: edit(events),
    inputs: [...seen.inputs],
  };
}

describe('src/composition/mcp-editing.ts', () => {
  it('validates the untouched view as valid with an empty diff, and writes nothing', async () => {
    const { editor, view, repository } = await setup();
    const proposal = await proposalFrom(view, (events) => events);
    repository.writeLog.length = 0;

    const result = await editor.validate(SLUG, proposal);

    expect(result).toMatchObject({
      kind: 'checked',
      isValid: true,
      diff: { changed: 0 },
    });
    expect(repository.writeLog).toStrictEqual([]);
  });

  it('validates and saves an optional repeat retry guard', async () => {
    const { editor, view, library } = await setup();
    const guard = {
      predicate: {
        kind: 'element',
        target: {
          locator: { kind: 'role', role: 'button', name: 'Continue' },
          nth: null,
          framePath: [],
          description: 'Continue button',
        },
        state: 'visible',
      },
      windowMs: 0,
    };
    const proposal = await proposalFrom(view, (events) => {
      const offsetMs =
        Math.max(0, ...events.map((event) => Number(event['offsetMs']))) + 1;
      const index = events.length;
      return [
        ...events,
        {
          index,
          offsetMs,
          pageId: 'page1',
          kind: 'repeat',
          until: guard,
          retryWhen: guard,
          maxIterations: 15,
          ifExhausted: 'fail',
          body: [
            {
              index: index + 1,
              offsetMs: offsetMs + 1,
              pageId: 'page1',
              kind: 'reload',
            },
          ],
        },
      ];
    });

    const validation = await editor.validate(SLUG, proposal);
    const updated = await editor.update(SLUG, {
      ...proposal,
      client: ME,
      note: 'add guarded repeat',
    });
    const saved = await library.load(SLUG);

    expect(validation).toMatchObject({ kind: 'checked', isValid: true });
    expect(updated.kind).toBe('updated');
    expect(saved.events.at(-1)).toMatchObject({
      kind: 'repeat',
      retryWhen: guard,
      ifExhausted: 'fail',
    });
  });

  it('keeps the stored password through an edit and never returns it', async () => {
    const { editor, view, library } = await setup();
    const proposal = await proposalFrom(view, (events) => {
      const [visit, user, password, ...rest] = events;
      return [visit, password, user, ...rest];
    });

    const result = await editor.update(SLUG, {
      ...proposal,
      client: ME,
      note: 'reorder',
    });

    expect(result.kind).toBe('updated');
    expect(JSON.stringify(result)).not.toContain(SECRET);
    const saved = await library.load(SLUG);
    expect(JSON.stringify(saved.events)).toContain(SECRET);
    expect(saved.events[1]).toMatchObject({
      kind: 'fill',
      value: SECRET,
      isSensitive: true,
    });
    expect(saved.events[0]).toMatchObject({
      url: 'https://bank.test/login?next=/home',
    });
  });

  it('refuses the password in a fill on another site, writing nothing', async () => {
    const { editor, view, library } = await setup();
    const before = await library.load(SLUG);
    const proposal = await proposalFrom(view, (events) => {
      const [visit, user, password, show, other, search] = events;
      return [visit, user, show, other, password, search];
    });

    const result = await editor.update(SLUG, {
      ...proposal,
      client: ME,
      note: '',
    });

    expect(result).toMatchObject({
      kind: 'invalid',
      problems: [{ path: 'events[4].value' }],
    });
    expect(await library.load(SLUG)).toStrictEqual(before);
    expect(JSON.stringify(result)).not.toContain(SECRET);
  });

  it('validates a dropped password with the warning that it is no longer used', async () => {
    const { editor, view } = await setup();
    const proposal = await proposalFrom(view, (events) =>
      events.filter((_, index) => index !== 2),
    );

    const result = await editor.validate(SLUG, proposal);

    expect(result).toMatchObject({
      kind: 'checked',
      isValid: true,
      warnings: ['the masked value of step 2 is no longer used'],
    });
  });

  it('answers a stale revision with the current one', async () => {
    const { editor, view } = await setup();
    const proposal = await proposalFrom(view, (events) => events);

    const result = await editor.update(SLUG, {
      ...proposal,
      revision: 'old',
      client: ME,
      note: '',
    });

    expect(result).toStrictEqual({
      kind: 'stale',
      revision: proposal.revision,
    });
  });

  it('undoes an update and the password is still the stored one', async () => {
    const { editor, view, library } = await setup();
    const original = await library.load(SLUG);
    const proposal = await proposalFrom(view, (events) => events.slice(0, 2));
    await editor.update(SLUG, { ...proposal, client: ME, note: '' });

    const undone = await editor.undo(SLUG, ME);

    expect(undone.kind).toBe('undone');
    expect((await library.load(SLUG)).events).toStrictEqual(original.events);
    expect(JSON.stringify(undone)).not.toContain(SECRET);
  });

  it('refuses an undo by a client that made no change', async () => {
    const { editor } = await setup();

    await expect(editor.undo(SLUG, ME)).resolves.toStrictEqual({
      kind: 'refused',
      reason: 'nothing-to-undo',
    });
  });

  it('turns a lock timeout and an unreadable file into messages without a path or content', async () => {
    const { editor, view, repository } = await setup();
    const proposal = await proposalFrom(view, (events) => events);

    repository.lockFailure = new Error(
      'C:\\data\\golden\\recording.json.lock is locked by another browser-recorder process.',
    );
    const busy = await editor
      .validate(SLUG, proposal)
      .catch((error: unknown) => error);
    repository.lockFailure = new Error(
      `ENOENT: no such file, open 'C:\\data\\${SECRET}.json'`,
    );
    const broken = await editor.undo(SLUG, ME).catch((error: unknown) => error);

    expect((busy as Error).message).toMatch(
      /another browser-recorder process; try again/u,
    );
    expect((busy as Error).message).not.toContain('C:');
    expect((broken as Error).message).toBe(
      'The recording "golden" could not be edited.',
    );
  });

  it('answers a proposal the strict check refuses as not valid, with its problems', async () => {
    const { editor, view } = await setup();
    const proposal = await proposalFrom(view, () => [{ kind: 'bogus' }]);

    const result = await editor.validate(SLUG, proposal);

    expect(result).toMatchObject({
      kind: 'checked',
      isValid: false,
      diff: { changed: 0 },
    });
    expect(result.kind === 'checked' ? result.problems.length : 0).toBe(1);
  });

  it('updates a recording on disk through the production editor', async () => {
    const root = createScratchDir('mcp-editing-');
    const library = createLibraryService({
      repository: createFileSystemRecordingRepository({ root }),
      renderScript: generateScript,
      now: () => new Date(),
    });
    await library.save(loginRecording());
    const seen = await library.load(SLUG);
    const shown = viewRecording(seen, revisionOf(seen));
    if (shown.kind !== 'view') throw new Error('too large');
    const { revision, inputs } = shown.view;
    const events = shown.view.events.slice(0, 2);

    const result = await createProductionMcpEditor(root).update(SLUG, {
      revision,
      events,
      inputs: [...inputs],
      client: ME,
      note: 'trim',
    });

    expect(result.kind).toBe('updated');
    expect((await library.load(SLUG)).events).toHaveLength(2);
  });

  it('adds an extract as version 4 and undoes it', async () => {
    const { editor, view, library } = await setup();
    const proposal = await proposalFrom(view, (events) => [
      ...events,
      addedStep(events, extractStep(0)),
    ]);

    await expect(
      editor.update(SLUG, { ...proposal, client: ME, note: 'add' }),
    ).resolves.toMatchObject({
      kind: 'updated',
    });
    expect((await library.load(SLUG)).schemaVersion).toBe(4);

    await expect(editor.undo(SLUG, ME)).resolves.toMatchObject({
      kind: 'undone',
    });
    expect((await library.load(SLUG)).schemaVersion).not.toBe(4);
  });

  it('refuses a repeated result name and a stale revision without writing', async () => {
    const { editor, view, repository } = await setup();
    const proposal = await proposalFrom(view, (events) => {
      const first = addedStep(events, extractStep(0));
      return [
        ...events,
        first,
        addedStep([...events, first], assertStep(0, { name: 'price' })),
      ];
    });
    repository.writeLog.length = 0;
    const signed = { ...proposal, client: ME, note: 'check' };

    const checked = await editor.validate(SLUG, signed);
    const stale = await editor.update(SLUG, {
      ...signed,
      revision: '0000000000000000',
    });

    expect(JSON.stringify(checked)).toContain('price repeats');
    expect(checked).toMatchObject({ isValid: false });
    expect(stale).not.toMatchObject({ kind: 'updated' });
    expect(repository.writeLog).toStrictEqual([]);
  });
});
