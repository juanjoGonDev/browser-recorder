import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import type { McpScreen } from '../../../src/tui/domain/app-state.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import { mcpClient, mcpView } from '../../support/tui-fixtures.ts';

function setup() {
  const fake = createFakeServices();
  fake.mcp = mcpView({
    clients: [
      mcpClient('claude-code'),
      mcpClient('cursor', {
        status: 'allowed',
        grants: { read: true, replay: true, edit: false },
      }),
    ],
  });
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

async function openMcp(harness: Harness): Promise<void> {
  await harness.controller.start();
  await harness.press(
    named('down'),
    named('down'),
    named('down'),
    named('return'),
  );
}

function screen(harness: Harness): McpScreen {
  const { screen: current } = harness.store.getState();
  if (current.kind !== 'mcp') throw new Error('not the MCP screen');
  return current;
}

function client(harness: Harness, key: string) {
  return screen(harness).view.clients.find((entry) => entry.key === key);
}

describe('src/tui/application/mcp-flow.ts', () => {
  it('opens from the main menu and shows the clients', async () => {
    const harness = setup();

    await openMcp(harness);

    expect(screen(harness)).toMatchObject({ isLoading: false, selected: 0 });
    expect(screen(harness).view.clients).toHaveLength(2);
  });

  it('grants read to a pending client, which allows it', async () => {
    const harness = setup();
    await openMcp(harness);

    await harness.press(char('r'));

    expect(client(harness, 'claude-code')).toMatchObject({
      status: 'allowed',
      grants: { read: true, replay: false, edit: false },
    });
  });

  it('revokes the selected client', async () => {
    const harness = setup();
    await openMcp(harness);

    await harness.press(named('down'), char('x'));

    expect(client(harness, 'cursor')).toMatchObject({
      status: 'revoked',
      grants: { read: false, replay: false, edit: false },
    });
  });

  it('turns edit on only after a yes, and off at once', async () => {
    const harness = setup();
    await openMcp(harness);

    await harness.press(char('e'));
    expect(screen(harness).mode).toBe('confirm-edit');
    expect(client(harness, 'claude-code')?.grants.edit).toBe(false);
    await harness.press(char('n'));
    expect(screen(harness).mode).toBe('browse');
    expect(client(harness, 'claude-code')?.grants.edit).toBe(false);
    await harness.press(char('e'), char('y'));
    expect(client(harness, 'claude-code')).toMatchObject({
      status: 'allowed',
      grants: { edit: true },
    });
    await harness.press(char('e'));

    expect(screen(harness).mode).toBe('browse');
    expect(client(harness, 'claude-code')?.grants.edit).toBe(false);
  });

  it('forgets a client only after a yes', async () => {
    const harness = setup();
    await openMcp(harness);

    await harness.press(char('f'));
    expect(screen(harness).mode).toBe('confirm-forget');
    await harness.press(char('n'));
    expect(client(harness, 'claude-code')).toBeDefined();
    await harness.press(char('f'), char('y'));

    expect(client(harness, 'claude-code')).toBeUndefined();
    expect(screen(harness).mode).toBe('browse');
  });

  it('shows the connect instructions and leaves them, then the screen', async () => {
    const harness = setup();
    await openMcp(harness);

    await harness.press(char('c'));
    expect(screen(harness).mode).toBe('connect');
    await harness.press(named('escape'));
    expect(screen(harness).mode).toBe('browse');
    await harness.press(named('escape'));

    expect(harness.store.getState().screen.kind).toBe('main-menu');
  });

  it('reloads while the list is shown, not behind a prompt', async () => {
    const harness = setup();
    await openMcp(harness);
    harness.fake.mcp = mcpView({ clients: [mcpClient('codex')] });

    await harness.controller.refreshLibrary();
    expect(screen(harness).view.clients.map((entry) => entry.key)).toEqual([
      'codex',
    ]);
    await harness.press(char('f'));
    const loads = harness.fake.mcpLoadCount;
    await harness.controller.refreshLibrary();

    expect(harness.fake.mcpLoadCount).toBe(loads);
  });

  it('shows a failure inline and keeps the screen', async () => {
    const harness = setup();
    await openMcp(harness);
    harness.fake.mcpError = new Error('The grants file could not be written.');

    await harness.press(char('p'));

    expect(screen(harness).error).toBe('The grants file could not be written.');
  });

  it('does nothing to a client when there is none', async () => {
    const harness = setup();
    harness.fake.mcp = mcpView();
    await openMcp(harness);
    const loads = harness.fake.mcpLoadCount;

    await harness.press(char('r'), char('x'), char('f'));

    expect(screen(harness).mode).toBe('browse');
    expect(harness.fake.mcpLoadCount).toBe(loads);
  });
});
