import { rmSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { generateScript } from '../../../src/script-generation/domain/generate-script.ts';
import { createLibraryService } from '../../../src/script-library/application/library-service.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { EditorScreen } from '../../../src/tui/domain/app-state.ts';
import { rowValue } from '../../../src/tui/domain/edit-condition-form.ts';
import {
  formRows,
  type ConditionForm,
} from '../../../src/tui/domain/condition-form.ts';
import { inputRows } from '../../../src/tui/domain/input-form.ts';
import { pickRows } from '../../../src/tui/domain/pick-form.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { char, named } from '../../support/keys.ts';
import { MemoryRepository } from '../../support/logging-recording-repository.ts';
import { runNodeModule } from '../../support/run-node-module.ts';
import { createScratchDir } from '../../support/scratch-root.ts';
import { validEntry } from '../../support/tui-fixtures.ts';
import { cssTarget } from '../../support/workflow-steps.ts';

const FOLDER = 'booking';
const NEXT_MONTH = cssTarget('#next', 'next month');
const SLOT = cssTarget('button.slot', 'slot buttons');
const PAGE = 'booking-calendar.html?open=2026-12-01,2027-02-03,2027-02-04';
const MAX_MOVES = 40;
const BASE_ENV = {
  BROWSER_RECORDER_HEADLESS: '1',
  BROWSER_RECORDER_TODAY: '2026-12-10',
  TZ: 'UTC',
  // An empty path or flag is unset: never a real profile or keychain.
  BROWSER_RECORDER_USER_DATA_DIR: '',
  BROWSER_RECORDER_REAL_KEYCHAIN: '',
};

function click(offsetMs: number, target: typeof SLOT) {
  return {
    kind: 'click',
    offsetMs,
    pageId: 'page1',
    target,
    button: 'left',
    modifiers: [],
  } as const;
}

function plainRecording(url: string) {
  return recordingOf(
    [
      {
        kind: 'page-opened',
        offsetMs: 0,
        pageId: 'page1',
        openerPageId: null,
        cause: 'user',
        url: 'about:blank',
      },
      { kind: 'goto', offsetMs: 0, pageId: 'page1', url },
      click(400, NEXT_MONTH),
      click(800, SLOT),
    ],
    { name: 'Booking', slug: FOLDER },
  );
}

/** The editor driven by keys over the real library service. */
function startEditor(url: string) {
  const repository = new MemoryRepository();
  const library = createLibraryService({
    repository,
    renderScript: generateScript,
    now: () => new Date('2026-12-10T00:00:00.000Z'),
  });
  const fake = createFakeServices();
  fake.entries = [validEntry(FOLDER, 'Booking')];
  const services = {
    ...fake.services,
    library: {
      ...fake.services.library,
      openForEdit: (slug: string) => library.openForEdit(slug),
      saveSteps: (...args: Parameters<typeof library.saveSteps>) =>
        library.saveSteps(...args),
    },
  };
  const store = createAppStore();
  const controller = createTuiController({
    services,
    store,
    timers: createFakeTimers(createFakeClock(1000)),
  });
  return { repository, library, store, controller, url };
}

type Rig = ReturnType<typeof startEditor>;

function editor(rig: Rig): EditorScreen {
  const { screen } = rig.store.getState();
  if (screen.kind !== 'editor') throw new Error(`on ${screen.kind}`);
  return screen;
}

async function press(rig: Rig, ...keys: KeyPress[]): Promise<void> {
  for (const key of keys) await rig.controller.handleKey(key);
}

interface Focus {
  readonly id: string;
  readonly value: string;
}

function conditionFocus(form: ConditionForm): Focus {
  const row = formRows(form).at(form.focus);
  if (row === undefined) throw new Error('no row');
  const clause = form.clauses.at(0);
  if (row.field !== 'target' || clause === undefined) {
    return { id: row.field, value: rowValue(form, row) };
  }
  const target = form.targets.at(Number(clause.target));
  return { id: row.field, value: target?.description ?? '' };
}

/** The id and value of the focused row of whichever form is open. */
function focused(rig: Rig): Focus {
  const { mode } = editor(rig);
  if (mode.kind === 'condition') return conditionFocus(mode.form);
  if (mode.kind !== 'input-form' && mode.kind !== 'pick-form') {
    throw new Error(`no form on ${mode.kind}`);
  }
  const rows = mode.kind === 'input-form' ? inputRows : pickRows;
  const row = rows(mode.form.values).at(mode.form.focus);
  if (row === undefined) throw new Error('no row');
  return { id: row.id, value: mode.form.values[row.id] ?? '' };
}

async function focusRow(rig: Rig, id: string): Promise<void> {
  for (let move = 0; move < MAX_MOVES; move += 1) {
    if (focused(rig).id === id) return;
    await press(rig, named('down'));
  }
  throw new Error(`no row ${id}`);
}

async function cycleTo(rig: Rig, id: string, wanted: string): Promise<void> {
  await focusRow(rig, id);
  for (let move = 0; move < MAX_MOVES; move += 1) {
    if (focused(rig).value === wanted) return;
    await press(rig, named('right'));
  }
  throw new Error(`${id} never reached ${wanted}`);
}

async function typeIn(rig: Rig, id: string, text: string): Promise<void> {
  await focusRow(rig, id);
  const { length } = focused(rig).value;
  for (let at = 0; at < length; at += 1) await press(rig, named('backspace'));
  for (const letter of text) await press(rig, char(letter));
}

async function declareFrom(rig: Rig): Promise<void> {
  await press(rig, char('n'), char('a'));
  await typeIn(rig, 'name', 'from');
  await cycleTo(rig, 'type', 'date');
  await cycleTo(rig, 'required', 'no');
  await typeIn(rig, 'default', 'today');
  await press(rig, named('return'), named('escape'));
}

async function pickTheSlot(rig: Rig): Promise<void> {
  await press(rig, named('down'), named('down'), named('down'), char('f'));
  await press(rig, char('e'));
  await cycleTo(rig, 'source', 'attribute');
  await typeIn(rig, 'attribute', 'data-date');
  await press(rig, named('return'));
}

async function repeatUntilSlot(rig: Rig): Promise<void> {
  await press(rig, named('up'), char('l'), char('e'));
  await typeIn(rig, 'window', '0.5');
  await cycleTo(rig, 'check', 'some');
  await cycleTo(rig, 'target', 'slot buttons');
  await cycleTo(rig, 'where', 'date');
  await cycleTo(rig, 'source', 'attribute');
  await typeIn(rig, 'attribute', 'data-date');
  await cycleTo(rig, 'operator', 'on-or-after');
  await typeIn(rig, 'value', '{from}');
  await cycleTo(rig, 'formats', 'iso');
  await press(rig, named('return'));
}

describe('editing inputs, pick-first and repeat with the keys alone', () => {
  let server: FixtureServer;
  let scratch: string;

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('editor-loops-');
  });

  afterAll(async () => {
    await server.close();
    rmSync(scratch, { recursive: true, force: true });
  });

  it('builds the booking recording from a plain one and replays it headless', async () => {
    const rig = startEditor(server.urlFor(PAGE));
    rig.repository.files.set(FOLDER, {
      recordingJson: JSON.stringify(plainRecording(rig.url), null, 2),
      scriptMjs: '',
    });
    await rig.controller.start();
    await press(rig, named('down'), named('return'), char('e'));
    await declareFrom(rig);
    await pickTheSlot(rig);
    await repeatUntilSlot(rig);
    expect(editor(rig).error).toBeNull();
    await press(rig, char('s'));
    expect(editor(rig).error).toBeNull();

    const saved = await rig.library.load(FOLDER);
    expect(saved.schemaVersion).toBe(3);
    expect(saved.inputs?.map((input) => input.name)).toEqual(['from']);
    expect(saved.events.map((event) => event.kind)).toEqual([
      'page-opened',
      'goto',
      'repeat',
      'pick-first',
    ]);

    server.clearReports();
    const run = await runNodeModule(
      rig.repository.files.get(FOLDER)?.scriptMjs ?? '',
      { directory: scratch, env: BASE_ENV, shouldCloseStdin: false },
    );
    expect(run.exitCode).toBe(0);
    expect(server.reports()).toEqual(['slot:2027-02-03']);
    expect([...run.stdout.matchAll(/^::iter 2 /gmu)]).toHaveLength(2);
  });
});
