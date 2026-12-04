import { describe, expect, it } from 'vitest';

import { createAppStore } from '../../../src/tui/application/app-store.ts';
import { createTuiController } from '../../../src/tui/application/tui-controller.ts';
import type { KeyPress } from '../../../src/tui/application/ports/terminal.ts';
import type { AppAction } from '../../../src/tui/domain/app-action.ts';
import type {
  AppState,
  NewRecordingScreen,
} from '../../../src/tui/domain/app-state.ts';
import {
  appReducer,
  initialState,
} from '../../../src/tui/domain/app-reducer.ts';
import { chosenCertificate } from '../../../src/tui/domain/certificate-picker.ts';
import { keymap } from '../../../src/tui/domain/keymap.ts';
import { emptyField } from '../../../src/tui/domain/text-input.ts';
import { renderNewRecordingScreen } from '../../../src/tui/render/screens/new-recording-screen.ts';
import { createFakeServices } from '../../support/fake-app-services.ts';
import { createFakeClock, createFakeTimers } from '../../support/fake-clock.ts';
import { char, named } from '../../support/keys.ts';
import { plainContext } from '../../support/render-context.ts';
import {
  BROWSER_VIEWS,
  certificateView,
  newRecordingScreen,
} from '../../support/tui-fixtures.ts';

const ALPHA = certificateView('a', 'Alpha');
const OLD = certificateView('x', 'Old', { status: 'expired', daysLeft: 0 });

function on(screen: NewRecordingScreen): AppState {
  return { ...initialState(), screen };
}

function reduce(state: AppState, ...actions: AppAction[]): AppState {
  return actions.reduce(appReducer, state);
}

function form(state: AppState): NewRecordingScreen {
  if (state.screen.kind !== 'new-recording') throw new Error('not the form');
  return state.screen;
}

function loaded(overrides: Partial<NewRecordingScreen> = {}): AppState {
  return on(
    newRecordingScreen({
      browsers: BROWSER_VIEWS,
      certificates: [ALPHA, OLD],
      ...overrides,
    }),
  );
}

describe('src/tui/domain/reduce-form.ts certificate fields', () => {
  it('opens on "No certificate" with no certificates until they load', () => {
    const state = reduce(initialState(), {
      type: 'navigate',
      target: 'new-recording',
    });
    expect(form(state)).toMatchObject({
      certificates: [],
      certificateIndex: 0,
      origins: emptyField(),
    });
  });

  it('stores the loaded certificates and keeps the default choice', () => {
    const state = reduce(on(newRecordingScreen()), {
      type: 'form-certificates-loaded',
      certificates: [ALPHA],
    });
    expect(form(state)).toMatchObject({
      certificates: [ALPHA],
      certificateIndex: 0,
    });
  });

  it('keeps the chosen certificate when a late list arrives', () => {
    const state = reduce(
      on(newRecordingScreen({ focus: 'certificate' })),
      { type: 'form-certificates-loaded', certificates: [ALPHA] },
      { type: 'cycle-option', delta: 1 },
    );
    const reloaded = reduce(state, {
      type: 'form-certificates-loaded',
      certificates: [OLD, ALPHA],
    });
    expect(chosenCertificate(form(reloaded))?.id).toBe('a');
    const gone = reduce(state, {
      type: 'form-certificates-loaded',
      certificates: [OLD],
    });
    expect(form(gone).certificateIndex).toBe(0);
  });

  it('cycles the certificate and prefills the https origin of the start URL', () => {
    const state = loaded({
      focus: 'certificate',
      startUrl: emptyField('https://portal.example.test/login'),
    });
    const next = reduce(state, { type: 'cycle-option', delta: 1 });
    expect(form(next).certificateIndex).toBe(1);
    expect(form(next).origins.value).toBe('https://portal.example.test');
  });

  it.each([['http://insecure.test'], [''], ['not a url']])(
    'prefills empty origins for the start URL %j',
    (url) => {
      const state = loaded({ focus: 'certificate', startUrl: emptyField(url) });
      const next = reduce(state, { type: 'cycle-option', delta: 1 });
      expect(form(next).origins.value).toBe('');
    },
  );

  it('keeps origins the user already typed when cycling', () => {
    const state = loaded({
      focus: 'certificate',
      startUrl: emptyField('https://a.test'),
      origins: emptyField('https://mine.test'),
    });
    const next = reduce(state, { type: 'cycle-option', delta: 1 });
    expect(form(next).origins.value).toBe('https://mine.test');
  });

  it('visits the origins field only while a certificate is chosen', () => {
    const none = loaded({ focus: 'profile' });
    const next = reduce(none, { type: 'switch-field' });
    expect(form(next).focus).toBe('certificate');
    expect(form(reduce(next, { type: 'switch-field' })).focus).toBe('name');
    const chosen = loaded({ focus: 'certificate', certificateIndex: 1 });
    expect(form(reduce(chosen, { type: 'switch-field' })).focus).toBe(
      'origins',
    );
  });

  it('types into the origins field only when it has focus', () => {
    const typed = reduce(loaded({ focus: 'origins', certificateIndex: 1 }), {
      type: 'edit-text',
      edit: { kind: 'insert', text: 'https://a.test' },
    });
    expect(form(typed).origins.value).toBe('https://a.test');
    const ignored = reduce(
      loaded({ focus: 'certificate', certificateIndex: 1 }),
      { type: 'edit-text', edit: { kind: 'insert', text: 'x' } },
    );
    expect(form(ignored).origins.value).toBe('');
  });

  it('maps the keys: cycle on the certificate, text on the origins', () => {
    const press = (state: AppState, key: KeyPress) => keymap(state, key);
    const certificate = loaded({ focus: 'certificate' });
    expect(press(certificate, named('right'))).toEqual({
      kind: 'cycle-option',
      delta: 1,
    });
    expect(press(certificate, char('x'))).toBeNull();
    const origins = loaded({ focus: 'origins', certificateIndex: 1 });
    expect(press(origins, char('x'))).toEqual({
      kind: 'edit-text',
      edit: { kind: 'insert', text: 'x' },
    });
  });
});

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
  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  return { fake, store, controller, press, type, settle };
}

type Harness = ReturnType<typeof setup>;

/** Opens the form with a name and URL typed, focus on the certificate. */
async function fillForm(harness: Harness, url = 'https://shop.test/login') {
  await harness.controller.start();
  await harness.press(named('return'));
  await harness.settle();
  await harness.type('Demo');
  await harness.press(named('tab'));
  await harness.type(url);
  await harness.press(named('tab'), named('tab'), named('tab'));
}

function current(harness: Harness): NewRecordingScreen {
  return form(harness.store.getState());
}

describe('src/tui/application/recording-flow.ts certificate', () => {
  it('lists the stored certificates when the form opens', async () => {
    const harness = setup();
    harness.fake.certificates = [ALPHA];
    await fillForm(harness);
    expect(current(harness).certificates).toEqual([ALPHA]);
    expect(current(harness).focus).toBe('certificate');
  });

  it('starts without a certificate when the picker is untouched', async () => {
    const harness = setup();
    harness.fake.certificates = [ALPHA];
    await fillForm(harness);
    await harness.press(named('return'));
    expect(harness.fake.startRequests).toHaveLength(1);
    expect(harness.fake.startRequests[0]).not.toHaveProperty('certificate');
    expect(harness.store.getState().screen.kind).toBe('recording');
  });

  it('starts with the chosen certificate and the prefilled origin', async () => {
    const harness = setup();
    harness.fake.certificates = [ALPHA];
    await fillForm(harness);
    await harness.press(named('right'));
    expect(current(harness).origins.value).toBe('https://shop.test');
    await harness.press(named('return'));
    expect(harness.fake.startRequests[0]?.certificate).toEqual({
      id: 'a',
      origins: ['https://shop.test'],
    });
  });

  it('starts with edited origins, paths stripped', async () => {
    const harness = setup();
    harness.fake.certificates = [ALPHA];
    await fillForm(harness);
    await harness.press(named('right'), named('tab'));
    await harness.press(named('u', { ctrl: true }));
    await harness.type('https://a.test/x https://b.test');
    await harness.press(named('return'));
    expect(harness.fake.startRequests[0]?.certificate).toEqual({
      id: 'a',
      origins: ['https://a.test', 'https://b.test'],
    });
  });

  it('refuses an expired certificate inline and does not start', async () => {
    const harness = setup();
    harness.fake.certificates = [ALPHA, OLD];
    await fillForm(harness);
    await harness.press(named('right'), named('right'), named('return'));
    expect(current(harness).error).toBe('The certificate "Old" is expired.');
    expect(harness.fake.startRequests).toEqual([]);
  });

  it.each([
    ['', /at least one origin/u],
    ['http://insecure.test', /https/u],
  ])(
    'refuses the origins %j inline and does not start',
    async (text, message) => {
      const harness = setup();
      harness.fake.certificates = [ALPHA];
      await fillForm(harness);
      await harness.press(named('right'), named('tab'));
      await harness.press(named('u', { ctrl: true }));
      await harness.type(text);
      await harness.press(named('return'));
      expect(current(harness).error).toMatch(message);
      expect(harness.fake.startRequests).toEqual([]);
    },
  );

  it('leaves the origins empty for a blank or non-https start URL', async () => {
    const harness = setup();
    harness.fake.certificates = [ALPHA];
    await fillForm(harness, '');
    await harness.press(named('right'));
    expect(current(harness).origins.value).toBe('');
    await harness.press(named('return'));
    expect(harness.fake.startRequests).toEqual([]);
    expect(current(harness).error).toMatch(/at least one origin/u);
  });

  it('shows a start failure about the certificate and keeps the form', async () => {
    const harness = setup();
    harness.fake.certificates = [ALPHA];
    harness.fake.startError = new Error('The certificate "Alpha" is expired.');
    await fillForm(harness);
    await harness.press(named('right'), named('return'));
    expect(current(harness).error).toBe('The certificate "Alpha" is expired.');
  });

  it('still opens the form when the vault cannot be listed', async () => {
    const harness = setup();
    harness.fake.certificatesError = new Error('Vault unreadable.');
    await fillForm(harness);
    expect(current(harness).certificates).toEqual([]);
    await harness.press(named('return'));
    expect(harness.fake.startRequests).toHaveLength(1);
  });
});

describe('src/tui/render/screens/new-recording-screen.ts certificate', () => {
  const view = (overrides: Partial<NewRecordingScreen> = {}) =>
    renderNewRecordingScreen(
      newRecordingScreen({
        browsers: BROWSER_VIEWS,
        certificates: [ALPHA, OLD],
        ...overrides,
      }),
      plainContext(),
    );

  it('shows "No certificate" by default, after the browser and profile', () => {
    const text = view().body.join('\n');
    expect(text).toContain('No certificate');
    expect(text.indexOf('Profile')).toBeLessThan(
      text.indexOf('No certificate'),
    );
    expect(text).not.toContain('Origins');
  });

  it('aligns the values of the browser, profile and certificate rows', () => {
    const lines = view({ certificateIndex: 1 }).body;
    const column = (title: string, value: string): number => {
      const line = lines.find((row) => row.includes(title)) ?? '';
      return line.indexOf(value);
    };
    const browser = column('Browser', BROWSER_VIEWS[0]?.label ?? '');
    expect(browser).toBeGreaterThan(0);
    expect(column('Certificate', 'Alpha')).toBe(browser);
    expect(column('Profile', 'Managed')).toBe(browser);
  });

  it('shows the origins field once a certificate is chosen', () => {
    const text = view({
      certificateIndex: 1,
      origins: emptyField('https://a.test'),
    }).body.join('\n');
    expect(text).toContain('Alpha (valid)');
    expect(text).toContain('Origins');
    expect(text).toContain('https://a.test');
  });

  it('marks the certificate row focused and offers the change hint', () => {
    const focused = view({ focus: 'certificate' });
    expect(focused.body.join('\n')).toContain('◂ No certificate ▸');
    expect(focused.hints.map((hint) => hint.key)).toContain('←→');
    const origins = view({ focus: 'origins', certificateIndex: 1 });
    expect(origins.hints.map((hint) => hint.key)).not.toContain('←→');
  });

  it('wraps a long error instead of clipping it', () => {
    const error = 'The certificate vault cannot be read right now. '
      .repeat(3)
      .trim();
    const text = view({ error }).body.join('\n').replaceAll(/\s+/gu, ' ');
    expect(text).toContain(error.slice(-25));
  });
});
