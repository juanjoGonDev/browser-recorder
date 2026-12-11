import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import type { CertificatesScreen } from '../../../src/tui/domain/app-state.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import { certificateView } from '../../support/tui-fixtures.ts';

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

async function openCertificates(harness: Harness): Promise<void> {
  await harness.controller.start();
  await harness.press(named('down'), named('down'), named('return'));
}

function screen(harness: Harness): CertificatesScreen {
  const { screen: current } = harness.store.getState();
  if (current.kind !== 'certificates') throw new Error('not certificates');
  return current;
}

/** Opens import step 1, types a path and a password. */
async function fillStep1(harness: Harness, password = 'hunter2') {
  await harness.press(char('i'));
  await harness.type('/certs/id.p12');
  await harness.press(named('tab'));
  await harness.type(password);
}

async function reachStep2(harness: Harness): Promise<void> {
  await openCertificates(harness);
  await fillStep1(harness);
  await harness.press(named('return'));
}

describe('src/tui/application/certificates-flow.ts', () => {
  it('opens from the main menu and lists the certificates', async () => {
    const harness = setup();
    harness.fake.certificates = [certificateView('a', 'Alpha')];
    await openCertificates(harness);
    expect(screen(harness).entries.map((entry) => entry.label)).toEqual([
      'Alpha',
    ]);
  });

  it('shows a list failure inline and stays usable', async () => {
    const harness = setup();
    harness.fake.certificatesError = new Error('Vault unreadable.');
    await openCertificates(harness);
    expect(screen(harness).error).toBe('Vault unreadable.');
    await harness.press(named('escape'));
    expect(harness.store.getState().screen.kind).toBe('main-menu');
  });

  it('returns to the main menu on Esc from the list', async () => {
    const harness = setup();
    await openCertificates(harness);
    await harness.press(named('escape'));
    expect(harness.store.getState().screen.kind).toBe('main-menu');
  });

  describe('import step 1', () => {
    it('inspects the typed path and password, then clears the password', async () => {
      const harness = setup();
      await openCertificates(harness);
      await fillStep1(harness);
      await harness.press(named('return'));
      expect(harness.fake.certificateCalls.inspected).toEqual([
        { path: '/certs/id.p12', password: 'hunter2' },
      ]);
      expect(JSON.stringify(harness.store.getState())).not.toContain('hunter2');
    });

    it('clears the password before the inspection settles', async () => {
      const harness = setup();
      await openCertificates(harness);
      let seenDuringCall = '';
      harness.fake.services.certificates.inspectImport = (request) => {
        seenDuringCall = JSON.stringify(harness.store.getState());
        return Promise.resolve({
          ...harness.fake.pendingImport,
          token: request.path,
        });
      };
      await fillStep1(harness);
      await harness.press(named('return'));
      expect(seenDuringCall).not.toContain('hunter2');
    });

    it('shows a failure inline, clears the password and stays on step 1', async () => {
      const harness = setup();
      harness.fake.inspectError = new Error('Wrong password.');
      await openCertificates(harness);
      await fillStep1(harness);
      await harness.press(named('return'));
      const current = screen(harness);
      expect(current.error).toBe('Wrong password.');
      expect(current.mode).toMatchObject({
        kind: 'import-source',
        path: { value: '/certs/id.p12' },
        password: { value: '' },
      });
      expect(JSON.stringify(harness.store.getState())).not.toContain('hunter2');
    });

    it('names the existing label for a duplicate and never asks for a label', async () => {
      const harness = setup();
      harness.fake.inspectError = new Error(
        'This certificate is already imported as "FNMT personal".',
      );
      await openCertificates(harness);
      await fillStep1(harness);
      await harness.press(named('return'));
      expect(screen(harness).error).toContain('FNMT personal');
      expect(screen(harness).mode.kind).toBe('import-source');
    });

    it('asks for a path when it is empty, without inspecting', async () => {
      const harness = setup();
      await openCertificates(harness);
      await harness.press(char('i'), named('return'));
      expect(harness.fake.certificateCalls.inspected).toEqual([]);
      expect(screen(harness).error).toMatch(/path/i);
    });

    it('discards the file token when step 1 was left during the inspection', async () => {
      const harness = setup();
      await openCertificates(harness);
      await fillStep1(harness);
      harness.fake.services.certificates.inspectImport = () => {
        harness.store.dispatch({ type: 'cancel-mode' });
        return Promise.resolve(harness.fake.pendingImport);
      };
      await harness.press(named('return'));
      expect(harness.fake.certificateCalls.discarded).toEqual(['token-1']);
      expect(screen(harness).mode.kind).toBe('browse');
    });

    it('cancels with Esc: nothing stored, no password, back to the list', async () => {
      const harness = setup();
      await openCertificates(harness);
      await fillStep1(harness);
      await harness.press(named('escape'));
      expect(screen(harness).mode.kind).toBe('browse');
      expect(JSON.stringify(harness.store.getState())).not.toContain('hunter2');
      expect(harness.fake.certificateCalls.committed).toEqual([]);
    });
  });

  describe('import step 2', () => {
    it('shows the suggested label prefilled and editable, with no password', async () => {
      const harness = setup();
      await reachStep2(harness);
      expect(screen(harness).mode).toMatchObject({
        kind: 'import-label',
        token: 'token-1',
        label: { value: 'ANA GARCIA LOPEZ' },
      });
      expect(JSON.stringify(harness.store.getState())).not.toContain('hunter2');
    });

    it('saves the edited label and selects the new entry in the list', async () => {
      const harness = setup();
      harness.fake.certificates = [
        certificateView('a', 'Alpha'),
        certificateView('z', 'Zulu'),
      ];
      await reachStep2(harness);
      await harness.press(named('u', { ctrl: true }));
      await harness.type('Work cert');
      await harness.press(named('return'));
      expect(harness.fake.certificateCalls.committed).toEqual([
        { token: 'token-1', label: 'Work cert' },
      ]);
      const current = screen(harness);
      expect(current.mode.kind).toBe('browse');
      expect(current.entries[current.cursor.selected]?.label).toBe('Work cert');
    });

    it('keeps step 2 and the token on an invalid or used label', async () => {
      const harness = setup();
      harness.fake.commitError = new Error(
        'That label is invalid or already used.',
      );
      await reachStep2(harness);
      await harness.press(named('return'));
      const current = screen(harness);
      expect(current.error).toBe('That label is invalid or already used.');
      expect(current.mode).toMatchObject({
        kind: 'import-label',
        token: 'token-1',
      });
    });

    it('refuses an empty label inline without calling the vault', async () => {
      const harness = setup();
      await reachStep2(harness);
      await harness.press(named('u', { ctrl: true }), named('return'));
      expect(harness.fake.certificateCalls.committed).toEqual([]);
      expect(screen(harness).error).toBe('A label is required.');
    });

    it.each([
      ['no usable OS keystore', 'There is no usable OS keystore.'],
      ['key missing', 'The vault key is missing.'],
      ['vault unreadable', 'The vault cannot be read.'],
    ])(
      'shows the %s failure inline and stores nothing',
      async (_name, text) => {
        const harness = setup();
        harness.fake.commitError = new Error(text);
        await reachStep2(harness);
        await harness.press(named('return'));
        expect(screen(harness).error).toBe(text);
        expect(screen(harness).mode.kind).toBe('import-label');
        expect(harness.fake.certificates).toEqual([]);
      },
    );

    it('discards the pending import on Esc', async () => {
      const harness = setup();
      await reachStep2(harness);
      await harness.press(named('escape'));
      expect(harness.fake.certificateCalls.discarded).toEqual(['token-1']);
      expect(screen(harness).mode.kind).toBe('browse');
      expect(harness.fake.certificateCalls.committed).toEqual([]);
    });

    it('discards the pending import when quitting', async () => {
      const harness = setup();
      await reachStep2(harness);
      await harness.press(named('c', { ctrl: true }));
      expect(harness.fake.certificateCalls.discarded).toEqual(['token-1']);
      expect(harness.store.getState().isQuitting).toBe(true);
    });
  });

  describe('rename', () => {
    it.each([
      ['valid', {}],
      ['expiring soon', { status: 'expiring-soon', daysLeft: 10 } as const],
      ['expired', { status: 'expired', daysLeft: 0 } as const],
    ])('renames a %s certificate', async (_name, overrides) => {
      const harness = setup();
      harness.fake.certificates = [certificateView('a', 'Alpha', overrides)];
      harness.fake.assignedCounts = { a: 2 };
      await openCertificates(harness);
      await harness.press(char('r'), named('u', { ctrl: true }));
      await harness.type('Renamed');
      await harness.press(named('return'));
      expect(harness.fake.certificateCalls.renamed).toEqual([
        { id: 'a', label: 'Renamed' },
      ]);
      expect(screen(harness).entries[0]?.label).toBe('Renamed');
      expect(screen(harness).mode.kind).toBe('browse');
    });

    it('prefills the current label and shows a collision inline', async () => {
      const harness = setup();
      harness.fake.certificates = [certificateView('a', 'Alpha')];
      harness.fake.certificateRenameError = new Error(
        'That label is invalid or already used.',
      );
      await openCertificates(harness);
      await harness.press(char('r'));
      expect(screen(harness).mode).toMatchObject({
        kind: 'rename',
        field: { value: 'Alpha' },
      });
      await harness.press(named('return'));
      expect(screen(harness).error).toBe(
        'That label is invalid or already used.',
      );
      expect(screen(harness).mode.kind).toBe('rename');
    });

    it('cancels with Esc without renaming', async () => {
      const harness = setup();
      harness.fake.certificates = [certificateView('a', 'Alpha')];
      await openCertificates(harness);
      await harness.press(char('r'), named('escape'));
      expect(screen(harness).mode.kind).toBe('browse');
      expect(harness.fake.certificateCalls.renamed).toEqual([]);
    });
  });

  describe('delete', () => {
    it('states how many recordings use it and defaults to keep', async () => {
      const harness = setup();
      harness.fake.certificates = [certificateView('a', 'Alpha')];
      harness.fake.assignedCounts = { a: 2 };
      await openCertificates(harness);
      await harness.press(char('d'));
      expect(screen(harness).mode).toEqual({
        kind: 'confirm-delete',
        id: 'a',
        label: 'Alpha',
        assignedCount: 2,
      });
      await harness.press(named('return'));
      expect(harness.fake.certificateCalls.removed).toEqual([]);
      expect(screen(harness).entries).toHaveLength(1);
      expect(screen(harness).mode.kind).toBe('browse');
    });

    it('deletes only after an explicit y', async () => {
      const harness = setup();
      harness.fake.certificates = [
        certificateView('a', 'Alpha'),
        certificateView('b', 'Bravo'),
      ];
      await openCertificates(harness);
      await harness.press(char('d'), char('y'));
      expect(harness.fake.certificateCalls.removed).toEqual(['a']);
      expect(screen(harness).entries.map((entry) => entry.id)).toEqual(['b']);
    });

    it('shows a delete failure inline', async () => {
      const harness = setup();
      harness.fake.certificates = [certificateView('a', 'Alpha')];
      harness.fake.certificateRemoveError = new Error('Vault unreadable.');
      await openCertificates(harness);
      await harness.press(char('d'), char('y'));
      expect(screen(harness).error).toBe('Vault unreadable.');
    });

    it('shows a failed usage count inline and opens no prompt', async () => {
      const harness = setup();
      harness.fake.certificates = [certificateView('a', 'Alpha')];
      harness.fake.countError = new Error('Recordings unreadable.');
      await openCertificates(harness);
      await harness.press(char('d'));
      expect(screen(harness).error).toBe('Recordings unreadable.');
      expect(screen(harness).mode.kind).toBe('browse');
    });

    it('does nothing to rename or delete an empty list', async () => {
      const harness = setup();
      await openCertificates(harness);
      await harness.press(char('r'), char('d'));
      expect(screen(harness).mode.kind).toBe('browse');
    });
  });
});
