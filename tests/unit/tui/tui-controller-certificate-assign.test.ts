import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import type { LibraryScreen } from '../../../src/tui/domain/app-state.ts';
import type { LibraryCertificateView } from '../../../src/tui/domain/app-views.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import { certificateView, validEntry } from '../../support/tui-fixtures.ts';

function setup() {
  const fake = createFakeServices();
  const store = createAppStore();
  const controller = createTuiController({
    services: fake.services,
    store,
    timers: createFakeTimers(createFakeClock(1000)),
  });
  async function press(...keys: KeyPress[]): Promise<void> {
    for (const key of keys) await controller.handleKey(key);
  }
  async function type(text: string): Promise<void> {
    for (const character of text) await controller.handleKey(char(character));
  }
  return { fake, store, controller, press, type };
}

type Harness = ReturnType<typeof setup>;

async function openLibrary(harness: Harness): Promise<void> {
  await harness.controller.start();
  await harness.press(named('down'), named('return'));
}

function library(harness: Harness): LibraryScreen {
  const { screen } = harness.store.getState();
  if (screen.kind !== 'library') throw new Error('not the library');
  return screen;
}

function assigned(
  id: string,
  origins: readonly string[],
  overrides: Partial<LibraryCertificateView> = {},
): LibraryCertificateView {
  return {
    id,
    origins,
    label: id,
    status: 'valid',
    daysLeft: 300,
    ...overrides,
  };
}

const ALPHA = certificateView('a', 'Alpha');
const OLD = certificateView('x', 'Old', { status: 'expired', daysLeft: 0 });

describe('src/tui/application/certificate-assign-flow.ts', () => {
  it('assigns a certificate with the origins derived from the recording', async () => {
    const harness = setup();
    harness.fake.entries = [validEntry('demo', 'Demo')];
    harness.fake.certificates = [ALPHA];
    harness.fake.suggestedOrigins = { demo: ['https://shop.test'] };
    await openLibrary(harness);
    await harness.press(char('c'));
    expect(library(harness).mode).toMatchObject({
      kind: 'assign-certificate',
      slug: 'demo',
      certificateIndex: 0,
      origins: { value: 'https://shop.test' },
    });
    await harness.press(named('right'), named('return'));
    expect(harness.fake.assigned).toEqual([
      {
        slug: 'demo',
        assignment: { id: 'a', origins: ['https://shop.test'] },
      },
    ]);
    expect(library(harness).mode.kind).toBe('browse');
  });

  it('edits the stored origins and saves exactly the edited list', async () => {
    const harness = setup();
    harness.fake.entries = [
      validEntry('demo', 'Demo', {
        certificate: assigned('a', ['https://old.test']),
      }),
    ];
    harness.fake.certificates = [ALPHA];
    // The real service answers an assigned recording with its stored origins.
    harness.fake.suggestedOrigins = { demo: ['https://old.test'] };
    await openLibrary(harness);
    await harness.press(char('c'));
    expect(library(harness).mode).toMatchObject({
      certificateIndex: 1,
      origins: { value: 'https://old.test' },
    });
    await harness.press(named('tab'), named('u', { ctrl: true }));
    await harness.type('https://new.test');
    await harness.press(named('return'));
    expect(harness.fake.assigned).toEqual([
      { slug: 'demo', assignment: { id: 'a', origins: ['https://new.test'] } },
    ]);
  });

  it('unassigns when "No certificate" is chosen', async () => {
    const harness = setup();
    harness.fake.entries = [
      validEntry('demo', 'Demo', {
        certificate: assigned('a', ['https://old.test']),
      }),
    ];
    harness.fake.certificates = [ALPHA];
    await openLibrary(harness);
    await harness.press(char('c'), named('left'), named('return'));
    expect(harness.fake.assigned).toEqual([{ slug: 'demo', assignment: null }]);
  });

  it('writes nothing for "No certificate" on a recording that had none', async () => {
    const harness = setup();
    harness.fake.entries = [validEntry('demo', 'Demo')];
    harness.fake.certificates = [ALPHA];
    await openLibrary(harness);
    await harness.press(char('c'), named('return'));
    expect(harness.fake.assigned).toEqual([]);
    expect(library(harness).mode.kind).toBe('browse');
  });

  it.each([
    ['http://insecure.test', /https/u],
    ['not a url', /valid/u],
    ['', /at least one origin/u],
  ])(
    'shows an inline error for %j and saves nothing',
    async (text, message) => {
      const harness = setup();
      harness.fake.entries = [validEntry('demo', 'Demo')];
      harness.fake.certificates = [ALPHA];
      await openLibrary(harness);
      await harness.press(char('c'), named('right'), named('tab'));
      await harness.press(named('u', { ctrl: true }));
      await harness.type(text);
      await harness.press(named('return'));
      expect(library(harness).error).toMatch(message);
      expect(library(harness).mode.kind).toBe('assign-certificate');
      expect(harness.fake.assigned).toEqual([]);
    },
  );

  it('refuses 33 distinct origins and an expired certificate', async () => {
    const harness = setup();
    harness.fake.entries = [validEntry('demo', 'Demo')];
    harness.fake.certificates = [ALPHA, OLD];
    await openLibrary(harness);
    const many = Array.from(
      { length: 33 },
      (_, index) => `https://h${String(index)}.test`,
    ).join(' ');
    await harness.press(char('c'), named('right'), named('tab'));
    await harness.press(named('u', { ctrl: true }));
    await harness.type(many);
    await harness.press(named('return'));
    expect(library(harness).error).toMatch(/32/u);
    await harness.press(named('tab'), named('right'));
    await harness.type('');
    await harness.press(named('return'));
    expect(library(harness).error).toBe('The certificate "Old" is expired.');
    expect(harness.fake.assigned).toEqual([]);
  });

  describe('with certificate requests', () => {
    const requested = ['https://c.test', 'https://a.test'];

    it('prefills the requested origins before the derived ones', async () => {
      const harness = setup();
      harness.fake.entries = [validEntry('demo', 'Demo')];
      harness.fake.certificates = [ALPHA];
      harness.fake.suggestedOrigins = { demo: requested };
      await openLibrary(harness);
      await harness.press(char('c'));
      expect(library(harness).mode).toMatchObject({
        kind: 'assign-certificate',
        origins: { value: 'https://c.test https://a.test' },
      });
    });

    it('prefills the stored origins, then the requested ones, with an assignment', async () => {
      const harness = setup();
      harness.fake.entries = [
        validEntry('demo', 'Demo', {
          certificate: assigned('a', ['https://a.test']),
        }),
      ];
      harness.fake.certificates = [ALPHA];
      harness.fake.suggestedOrigins = {
        demo: ['https://a.test', 'https://c.test'],
      };
      await openLibrary(harness);
      await harness.press(char('c'));
      expect(library(harness).mode).toMatchObject({
        certificateIndex: 1,
        origins: { value: 'https://a.test https://c.test' },
      });
    });

    it('saves nothing until Enter: Esc leaves the recording unchanged', async () => {
      const harness = setup();
      harness.fake.entries = [validEntry('demo', 'Demo')];
      harness.fake.certificates = [ALPHA];
      harness.fake.suggestedOrigins = { demo: requested };
      await openLibrary(harness);
      await harness.press(char('c'), named('right'), named('escape'));
      expect(harness.fake.assigned).toEqual([]);
      expect(library(harness).mode.kind).toBe('browse');
    });

    it('saves the requested origins when Enter confirms the untouched prefill', async () => {
      const harness = setup();
      harness.fake.entries = [validEntry('demo', 'Demo')];
      harness.fake.certificates = [ALPHA];
      harness.fake.suggestedOrigins = { demo: requested };
      await openLibrary(harness);
      await harness.press(char('c'), named('right'), named('return'));
      expect(harness.fake.assigned).toEqual([
        { slug: 'demo', assignment: { id: 'a', origins: requested } },
      ]);
    });

    it('still preselects "No certificate" for a stale assignment and keeps the suggestion', async () => {
      const harness = setup();
      harness.fake.entries = [
        validEntry('demo', 'Demo', {
          certificate: assigned('gone', ['https://a.test'], {
            label: null,
            status: 'missing',
            daysLeft: null,
          }),
        }),
      ];
      harness.fake.certificates = [ALPHA];
      harness.fake.suggestedOrigins = {
        demo: ['https://a.test', 'https://c.test'],
      };
      await openLibrary(harness);
      await harness.press(char('c'));
      expect(library(harness).mode).toMatchObject({
        certificateIndex: 0,
        origins: { value: 'https://a.test https://c.test' },
      });
      const { mode } = library(harness);
      expect(mode.kind === 'assign-certificate' && mode.notice).toMatch(
        /no longer/u,
      );
    });
  });

  it('cancels with Esc without changes', async () => {
    const harness = setup();
    harness.fake.entries = [validEntry('demo', 'Demo')];
    harness.fake.certificates = [ALPHA];
    await openLibrary(harness);
    await harness.press(char('c'), named('right'), named('escape'));
    expect(library(harness).mode.kind).toBe('browse');
    expect(harness.fake.assigned).toEqual([]);
  });

  it('does nothing on an empty library', async () => {
    const harness = setup();
    await openLibrary(harness);
    await harness.press(char('c'));
    expect(library(harness).mode.kind).toBe('browse');
  });

  it('does nothing on an unreadable recording', async () => {
    const harness = setup();
    harness.fake.entries = [{ kind: 'invalid', slug: 'bad', reason: 'broken' }];
    await openLibrary(harness);
    await harness.press(char('c'));
    expect(library(harness).mode.kind).toBe('browse');
  });

  it('preselects "No certificate" and flags a stale assignment', async () => {
    const harness = setup();
    harness.fake.entries = [
      validEntry('demo', 'Demo', {
        certificate: assigned('gone', ['https://old.test'], {
          label: null,
          status: 'missing',
          daysLeft: null,
        }),
      }),
    ];
    harness.fake.certificates = [ALPHA];
    await openLibrary(harness);
    await harness.press(char('c'));
    expect(library(harness).mode).toMatchObject({
      kind: 'assign-certificate',
      certificateIndex: 0,
      notice: 'The assigned certificate is no longer in the vault.',
    });
  });

  it('shows a vault failure inline and opens no picker', async () => {
    const harness = setup();
    harness.fake.entries = [validEntry('demo', 'Demo')];
    harness.fake.certificatesError = new Error('Vault unreadable.');
    await openLibrary(harness);
    await harness.press(char('c'));
    expect(library(harness).error).toBe('Vault unreadable.');
    expect(library(harness).mode.kind).toBe('browse');
  });

  it('shows a save failure inline and keeps the picker open', async () => {
    const harness = setup();
    harness.fake.entries = [validEntry('demo', 'Demo')];
    harness.fake.certificates = [ALPHA];
    harness.fake.suggestedOrigins = { demo: ['https://shop.test'] };
    harness.fake.services.library.assignCertificate = () =>
      Promise.reject(new Error('Could not save the recording.'));
    await openLibrary(harness);
    await harness.press(char('c'), named('right'), named('return'));
    expect(library(harness).error).toBe('Could not save the recording.');
    expect(library(harness).mode.kind).toBe('assign-certificate');
  });
});
