import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { ReplayView } from '../../../src/tui/domain/app-views.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { char, named } from '../../support/keys.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

function viewWith(dialogType: 'prompt' | 'confirm'): ReplayView {
  return {
    status: 'running',
    errorMessage: null,
    warnings: [],
    runDirectory: null,
    steps: [],
    pendingDialog: {
      id: 3,
      dialogType,
      message: 'Name?',
      defaultValue: 'Ana',
    },
  };
}

async function startReplay() {
  const fake = createFakeServices();
  const controller = createTuiController({
    services: fake.services,
    store: createAppStore(),
    timers: createFakeTimers(createFakeClock(1000)),
  });
  fake.entries = [validEntry('alpha', 'Alpha')];
  await controller.start();
  for (const key of [named('down'), named('return'), named('return')]) {
    await controller.handleKey(key);
  }
  return { fake, controller };
}

describe('src/tui/application/tui-controller.ts (replay dialogs)', () => {
  it('answers a waiting prompt with the typed text, then a confirm by key', async () => {
    const { fake, controller } = await startReplay();
    fake.replay.emit(viewWith('prompt'));
    await controller.handleKey(char('!'));
    await controller.handleKey(named('return'));
    fake.replay.emit(viewWith('confirm'));
    await controller.handleKey(char('d'));
    expect(fake.replay.answers).toEqual([
      { dialogId: 3, action: 'accept', promptText: 'Ana!' },
      { dialogId: 3, action: 'dismiss', promptText: null },
    ]);
  });
});
