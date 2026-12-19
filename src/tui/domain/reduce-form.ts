import type { AppState, FormFocus, NewRecordingScreen } from './app-state.ts';
import type { BrowserOptionView, CertificateView } from './app-views.ts';
import { cyclePicker } from './browser-picker.ts';
import {
  blankPicker,
  chosenCertificate,
  cycleCertificate,
  originOfStartUrl,
} from './certificate-picker.ts';
import type { TextEdit } from './intent.ts';
import { updateScreen } from './screen-update.ts';
import { applyEdit, emptyField } from './text-input.ts';

type FormUpdate = (screen: NewRecordingScreen) => NewRecordingScreen;

export function onForm(state: AppState, update: FormUpdate): AppState {
  return updateScreen(state, 'new-recording', update);
}

/** The form as the screen opens: empty fields, browsers still being detected. */
export function blankForm(): NewRecordingScreen {
  return {
    kind: 'new-recording',
    name: emptyField(),
    startUrl: emptyField(),
    focus: 'name',
    browsers: null,
    browserIndex: 0,
    profileIndex: 0,
    ...blankPicker(),
    error: null,
  };
}

export function browsersLoaded(
  state: AppState,
  browsers: readonly BrowserOptionView[],
): AppState {
  return onForm(state, (screen) => ({
    ...screen,
    browsers,
    browserIndex: 0,
    profileIndex: 0,
  }));
}

/** An empty list stops the "detecting" wait; the message explains why. */
export function browsersFailed(state: AppState, message: string): AppState {
  return onForm(state, (screen) => ({
    ...screen,
    browsers: [],
    error: message,
  }));
}

/** The first time a certificate is chosen, its origins start from the URL. */
function cycleCertificateField(
  screen: NewRecordingScreen,
  delta: number,
): NewRecordingScreen {
  const next = cycleCertificate(screen, delta);
  const isFirstChoice =
    chosenCertificate(screen) === null && chosenCertificate(next) !== null;
  if (!isFirstChoice || next.origins.value !== '') return next;
  return {
    ...next,
    origins: emptyField(originOfStartUrl(screen.startUrl.value)),
  };
}

function cycle(screen: NewRecordingScreen, delta: number): NewRecordingScreen {
  if (screen.focus === 'certificate') {
    return cycleCertificateField(screen, delta);
  }
  if (screen.focus !== 'browser' && screen.focus !== 'profile') return screen;
  return cyclePicker(screen, screen.focus, delta);
}

export function cycleOption(state: AppState, delta: number): AppState {
  return onForm(state, (screen) => cycle(screen, delta));
}

export function formCertificatesLoaded(
  state: AppState,
  certificates: readonly CertificateView[],
): AppState {
  return onForm(state, (screen) => {
    const keptId = chosenCertificate(screen)?.id;
    const kept = certificates.findIndex((item) => item.id === keptId);
    return { ...screen, certificates, certificateIndex: kept + 1 };
  });
}

const FOCUS_ORDER: readonly FormFocus[] = [
  'name',
  'url',
  'browser',
  'profile',
  'certificate',
  'origins',
];

/** The origins field only exists while a certificate is chosen. */
function nextFocus(screen: NewRecordingScreen): NewRecordingScreen {
  const order = FOCUS_ORDER.filter(
    (field) => field !== 'origins' || chosenCertificate(screen) !== null,
  );
  const at = order.indexOf(screen.focus);
  return { ...screen, focus: order[(at + 1) % order.length] ?? 'name' };
}

export function switchFormField(state: AppState): AppState {
  return onForm(state, nextFocus);
}

function editForm(
  screen: NewRecordingScreen,
  edit: TextEdit,
): NewRecordingScreen {
  switch (screen.focus) {
    case 'name':
      return { ...screen, error: null, name: applyEdit(screen.name, edit) };
    case 'url':
      return {
        ...screen,
        error: null,
        startUrl: applyEdit(screen.startUrl, edit),
      };
    case 'origins':
      return {
        ...screen,
        error: null,
        origins: applyEdit(screen.origins, edit),
      };
    case 'browser':
    case 'profile':
    case 'certificate':
      return screen;
  }
}

export function editFormText(state: AppState, edit: TextEdit): AppState {
  return onForm(state, (screen) => editForm(screen, edit));
}
