import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import type { ChangesScreen } from '../../../src/tui/domain/app-state.ts';
import type { ChangeView } from '../../../src/tui/domain/app-views.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';

function change(slug: string, file: string): ChangeView {
  return {
    slug,
    file,
    at: '2026-12-09T10:00:00.000Z',
    client: 'Claude-Code',
    tool: 'update',
    changed: 1,
    note: '',
    diff: ['~ step 1'],
  };
}

function setup() {
  const fake = createFakeServices();
  fake.changes = [change('booking', 'a.json'), change('login', 'b.json')];
  const store = createAppStore();
  const controller = createTuiController({
    services: fake.services,
    store,
    timers: createFakeTimers(createFakeClock(1000)),
  });
  async function press(...keys: KeyPress[]): Promise<void> {
    for (const key of keys) await controller.handleKey(key);
  }
  return { fake, store, controller, press };
}

type Harness = ReturnType<typeof setup>;

async function openChanges(harness: Harness): Promise<void> {
  await harness.controller.start();
  await harness.press(
    named('down'),
    named('down'),
    named('down'),
    named('return'),
    char('h'),
  );
}

function screen(harness: Harness): ChangesScreen {
  const { screen: current } = harness.store.getState();
  if (current.kind !== 'changes') throw new Error('not the Changes screen');
  return current;
}

describe('src/tui/application/changes-flow.ts', () => {
  it('opens from the MCP screen with h and lists the changes', async () => {
    const harness = setup();

    await openChanges(harness);

    expect(screen(harness)).toMatchObject({ isLoading: false, mode: 'list' });
    expect(screen(harness).entries).toHaveLength(2);
  });

  it('opens the detail with Enter and goes back to the list, then to the MCP screen', async () => {
    const harness = setup();
    await openChanges(harness);

    await harness.press(named('return'));
    expect(screen(harness).mode).toBe('detail');
    await harness.press(named('escape'));
    expect(screen(harness).mode).toBe('list');
    await harness.press(named('escape'));

    expect(harness.store.getState().screen.kind).toBe('mcp');
  });

  it('asks before restoring, restores the selected change and reloads with a notice', async () => {
    const harness = setup();
    await openChanges(harness);

    await harness.press(named('down'), char('r'));
    expect(screen(harness).mode).toBe('confirm-restore');
    await harness.press(char('y'));

    expect(harness.fake.restored).toStrictEqual(['login/b.json']);
    expect(screen(harness)).toMatchObject({
      mode: 'list',
      notice: 'Restored the version before this change.',
    });
  });

  it('restores nothing when the answer is no', async () => {
    const harness = setup();
    await openChanges(harness);

    await harness.press(char('r'), char('n'));

    expect(harness.fake.restored).toStrictEqual([]);
    expect(screen(harness).mode).toBe('list');
  });

  it('shows a failed restore inline and keeps the list', async () => {
    const harness = setup();
    await openChanges(harness);
    harness.fake.changesError = new Error('That change is no longer there.');

    await harness.press(char('r'), char('y'));

    expect(screen(harness)).toMatchObject({
      error: 'That change is no longer there.',
      mode: 'list',
    });
    expect(screen(harness).entries).toHaveLength(2);
  });

  it('does nothing on r with an empty history', async () => {
    const harness = setup();
    harness.fake.changes = [];
    await openChanges(harness);

    await harness.press(char('r'), named('return'));

    expect(screen(harness).mode).toBe('list');
  });
});
