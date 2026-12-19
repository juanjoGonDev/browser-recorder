import { describe, expect, it } from 'vitest';

import { runTui } from '../../../src/tui/application/tui-session.ts';
import {
  createFrameRenderer,
  createNoticeProbe,
} from '../../../src/tui/render/render-frame.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { createFakeTerminal } from '../../support/fake-terminal.ts';
import { validEntry } from '../../support/tui-fixtures.ts';

const HOME = '\u001b[H';

function start() {
  const fake = createFakeServices();
  const timers = createFakeTimers(createFakeClock(0));
  const terminal = createFakeTerminal({ columns: 80, rows: 24 });
  void runTui({
    services: fake.services,
    terminal,
    timers,
    renderFrame: createFrameRenderer(false),
    isNoticeDrawn: createNoticeProbe(false),
  });
  async function settle(): Promise<void> {
    for (let turn = 0; turn < 8; turn += 1) {
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      timers.flushDeferred();
    }
  }
  const lastFrame = (): string =>
    terminal.writes.filter((text) => text.startsWith(HOME)).at(-1) ?? '';
  return { fake, terminal, settle, lastFrame };
}

async function recordAndStop(
  app: ReturnType<typeof start>,
  requests: readonly string[],
): Promise<void> {
  app.fake.entries = [validEntry('demo', 'Demo')];
  app.fake.live.savedCertificateRequests = requests;
  await app.settle();
  app.terminal.press('return');
  await app.settle();
  app.terminal.type('Demo');
  app.terminal.press('return');
  await app.settle();
  app.terminal.press('s');
  await app.settle();
}

describe('src/tui certificate request notice (session over a fake terminal)', () => {
  it('shows the notice after stop, then the next key clears it and does its job', async () => {
    const app = start();
    await recordAndStop(app, ['https://secure.test']);
    const frame = app.lastFrame();
    expect(frame).toContain('Library');
    expect(frame).toContain('! https://secure.test asked for a client');
    expect(frame).toContain('assign it with c in the Library.');
    app.terminal.press('escape');
    await app.settle();
    expect(app.lastFrame()).toContain('New recording');
    expect(app.lastFrame()).not.toContain('asked for a client certificate');
  });

  it('lists several origins and a plain key only closes the notice', async () => {
    const app = start();
    await recordAndStop(app, ['https://a.test', 'https://b.test']);
    expect(app.lastFrame()).toContain('https://a.test and https://b.test');
    app.terminal.press('z');
    await app.settle();
    expect(app.lastFrame()).not.toContain('asked for a client certificate');
    expect(app.lastFrame()).toContain('Library');
  });

  it('shows no notice when nothing was requested', async () => {
    const app = start();
    await recordAndStop(app, []);
    expect(app.lastFrame()).toContain('Library');
    expect(app.lastFrame()).not.toContain('asked for a client certificate');
  });

  it('shows the failure and no notice when the save fails', async () => {
    const app = start();
    app.fake.live.stopError = new Error('disk full');
    await recordAndStop(app, ['https://secure.test']);
    expect(app.lastFrame()).toContain('disk full');
    expect(app.lastFrame()).not.toContain('asked for a client certificate');
  });

  it('keeps a notice that was never drawn until a frame shows it', async () => {
    const app = start();
    app.fake.entries = [validEntry('demo', 'Demo')];
    app.fake.live.savedCertificateRequests = ['https://secure.test'];
    await app.settle();
    app.terminal.press('return');
    await app.settle();
    app.terminal.type('Demo');
    app.terminal.press('return');
    await app.settle();
    app.terminal.resize({ columns: 30, rows: 8 });
    app.terminal.press('s');
    await app.settle();
    app.terminal.press('z');
    await app.settle();
    app.terminal.resize({ columns: 80, rows: 24 });
    await app.settle();
    expect(app.lastFrame()).toContain('asked for a client certificate');
    app.terminal.press('z');
    await app.settle();
    expect(app.lastFrame()).not.toContain('asked for a client certificate');
  });
});

describe('src/tui certificate request notice that leaves the Library unseen', () => {
  it('shows a never-drawn notice when the Library is reopened, then the next key closes it', async () => {
    const app = start();
    app.fake.entries = [validEntry('demo', 'Demo')];
    app.fake.live.savedCertificateRequests = ['https://secure.test'];
    await app.settle();
    app.terminal.press('return');
    await app.settle();
    app.terminal.type('Demo');
    app.terminal.press('return');
    await app.settle();
    app.terminal.resize({ columns: 30, rows: 8 });
    app.terminal.press('s');
    await app.settle();
    app.terminal.press('escape');
    await app.settle();
    app.terminal.resize({ columns: 80, rows: 24 });
    await app.settle();
    app.terminal.press('down');
    app.terminal.press('return');
    await app.settle();
    expect(app.lastFrame()).toContain('asked for a client certificate');
    app.terminal.press('z');
    await app.settle();
    expect(app.lastFrame()).not.toContain('asked for a client certificate');
  });
});
