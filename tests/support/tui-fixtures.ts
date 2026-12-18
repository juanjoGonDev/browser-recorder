import type { Recording } from '../../src/shared/domain/recording.ts';
import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';
import type { Target } from '../../src/shared/domain/locator.ts';
import type {
  NewRecordingScreen,
  RecordingScreen,
} from '../../src/tui/domain/app-state.ts';
import type {
  BrowserOptionView,
  CertificateView,
  EditableRecording,
  LibraryEntryView,
  McpClientView,
  McpView,
  PendingImportView,
  RecordingUpdateView,
} from '../../src/tui/domain/app-views.ts';
import { blankPicker } from '../../src/tui/domain/certificate-picker.ts';
import { emptyField } from '../../src/tui/domain/text-input.ts';
import {
  BRAVE_CHOICE,
  BUNDLED_CHOICE,
  WINDOW_DISPLAY,
} from './browser-fixtures.ts';

export function clickAt(
  offsetMs: number,
  description = 'Button',
): RecordingEvent {
  return {
    kind: 'click',
    offsetMs,
    pageId: 'page1',
    target: {
      locator: { kind: 'css', selector: '#x' },
      nth: null,
      framePath: [],
      description,
    },
    button: 'left',
    modifiers: [],
  };
}

/** The "Accept" button of a cookie banner. */
export const ACCEPT_TARGET: Target = {
  locator: { kind: 'role', role: 'button', name: 'Accept' },
  nth: null,
  framePath: [],
  description: 'button "Accept"',
};

/** An `if` that the "Accept" button is visible within 5 s. */
export function visibleIf(
  offsetMs: number,
  then: readonly RecordingEvent[],
  otherwise: readonly RecordingEvent[] = [],
): RecordingEvent {
  return {
    kind: 'if',
    offsetMs,
    pageId: 'page1',
    condition: {
      predicate: { kind: 'element', target: ACCEPT_TARGET, state: 'visible' },
      windowMs: 5000,
    },
    then,
    else: otherwise,
  };
}

/** A `repeat` until the "Accept" button is visible, failing when exhausted. */
export function repeatUntilVisible(
  offsetMs: number,
  body: readonly RecordingEvent[],
  maxIterations = 3,
): RecordingEvent {
  return {
    kind: 'repeat',
    offsetMs,
    pageId: 'page1',
    until: {
      predicate: { kind: 'element', target: ACCEPT_TARGET, state: 'visible' },
      windowMs: 5000,
    },
    maxIterations,
    ifExhausted: 'fail',
    body,
  };
}

export function passwordFill(offsetMs: number, value: string): RecordingEvent {
  return {
    kind: 'fill',
    offsetMs,
    pageId: 'page1',
    target: {
      locator: { kind: 'label', text: 'Password' },
      nth: null,
      framePath: [],
      description: 'Password',
    },
    value,
    isSensitive: true,
  };
}

/** `count` clicks one second apart, labelled `Step 0`, `Step 1`, ... */
export function clicks(count: number): RecordingEvent[] {
  return Array.from({ length: count }, (_, index) =>
    clickAt(index * 1000, `Step ${String(index)}`),
  );
}

export function validEntry(
  slug: string,
  name = slug,
  overrides: Partial<Extract<LibraryEntryView, { kind: 'valid' }>> = {},
): LibraryEntryView {
  return {
    kind: 'valid',
    slug,
    name,
    createdAt: '2026-10-05T12:30:00.000Z',
    durationMs: 65_000,
    stepCount: 7,
    ...overrides,
  };
}

export function recordingWith(events: readonly RecordingEvent[]): Recording {
  return {
    schemaVersion: 2,
    name: 'Checkout flow',
    slug: 'checkout-flow',
    startUrl: 'https://shop.test/',
    createdAt: '2026-10-05T12:30:00.000Z',
    updatedAt: '2026-10-05T12:31:00.000Z',
    status: 'complete',
    durationMs: 60_000,
    display: WINDOW_DISPLAY,
    browser: BUNDLED_CHOICE,
    events,
  };
}

/** A recording as the editor opens it from its Library folder. */
export function editableWith(
  events: readonly RecordingEvent[],
): EditableRecording {
  return {
    folder: 'checkout-flow',
    revision: 'opened',
    recording: recordingWith(events),
  };
}

/** A blank new-recording form; override only what a test cares about. */
export function newRecordingScreen(
  overrides: Partial<NewRecordingScreen> = {},
): NewRecordingScreen {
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
    ...overrides,
  };
}

/**
 * Brave with three profile options, then the bundled browser with one. This
 * is a generic two-browser list for position-based tests; it is NOT the
 * production order (see PRODUCTION_BROWSER_VIEWS).
 */
export const BROWSER_VIEWS: readonly BrowserOptionView[] = [
  {
    browserId: 'brave',
    label: 'Brave',
    profiles: [
      {
        choice: BRAVE_CHOICE,
        label: 'Managed (keeps logins)',
        note: null,
      },
      {
        choice: {
          browserId: 'brave',
          profileMode: 'copy-of-real',
          sourceProfile: 'Default',
        },
        label: 'Copy of Person 1 (Default)',
        note: 'Brave is running: the copy may miss its latest changes',
      },
      {
        choice: { ...BRAVE_CHOICE, profileMode: 'ephemeral' },
        label: 'Ephemeral (clean each time)',
        note: null,
      },
    ],
  },
  {
    browserId: 'bundled',
    label: 'Chromium (bundled)',
    profiles: [
      {
        choice: BUNDLED_CHOICE,
        label: 'Ephemeral (clean each time)',
        note: null,
      },
    ],
  },
];

const CHROME_VIEW: BrowserOptionView = {
  browserId: 'chrome',
  label: 'Chrome',
  profiles: [
    {
      choice: {
        browserId: 'chrome',
        profileMode: 'managed',
        sourceProfile: null,
      },
      label: 'Managed (keeps logins)',
      note: null,
    },
  ],
};

/** The real catalogue order: the bundled browser first, then installed ones. */
export const PRODUCTION_BROWSER_VIEWS: readonly BrowserOptionView[] = [
  ...BROWSER_VIEWS.filter((view) => view.browserId === 'bundled'),
  ...BROWSER_VIEWS.filter((view) => view.browserId !== 'bundled'),
  CHROME_VIEW,
];

/** A stored certificate; override only what a test cares about. */
export function certificateView(
  id: string,
  label = id,
  overrides: Partial<CertificateView> = {},
): CertificateView {
  return {
    id,
    label,
    commonName: `${label} CN`,
    validTo: '2027-10-05T00:00:00.000Z',
    status: 'valid',
    daysLeft: 300,
    ...overrides,
  };
}

/** What import step 1 returns unless a test overrides it. */
export const PENDING_IMPORT: PendingImportView = {
  token: 'token-1',
  suggestedLabel: 'ANA GARCIA LOPEZ',
  preview: {
    commonName: 'ANA GARCIA LOPEZ',
    validTo: '2027-10-05T00:00:00.000Z',
    status: 'valid',
    daysLeft: 300,
  },
};

/** A recording screen at rest; override only what a test cares about. */
export function recordingScreen(
  overrides: Partial<RecordingScreen> = {},
): RecordingScreen {
  return {
    kind: 'recording',
    name: 'Demo',
    browser: BUNDLED_CHOICE,
    warnings: [],
    startedAtMs: 0,
    events: [],
    pendingDialog: null,
    promptText: emptyField(),
    isConfirmingDiscard: false,
    isStopping: false,
    pausedAtMs: null,
    isConfirmingRestart: false,
    isRestarting: false,
    restartError: null,
    hasCrashedPage: false,
    ...overrides,
  };
}

/** An open recording update with nothing new; override what a test sends. */
export function recordingUpdateView(
  overrides: Partial<RecordingUpdateView> = {},
): RecordingUpdateView {
  return {
    events: [],
    pendingDialog: null,
    isClosed: false,
    isPaused: false,
    hasCrashedPage: false,
    certificateRequests: [],
    ...overrides,
  };
}

/** A known MCP client; pending with no grant unless a test says otherwise. */
export function mcpClient(
  key: string,
  overrides: Partial<McpClientView> = {},
): McpClientView {
  return {
    key,
    name: key,
    status: 'pending',
    grants: { read: false, replay: false, edit: false },
    lastSeenAt: '2026-12-09T10:00:00.000Z',
    ...overrides,
  };
}

/** What the MCP screen loads; no client and no activity by default. */
export function mcpView(overrides: Partial<McpView> = {}): McpView {
  return {
    clients: [],
    activity: [],
    connect: {
      claudeCode:
        "claude mcp add --scope user browser-recorder -- '/usr/bin/node' '/app/dist/main.js' mcp",
      json: '{\n  "mcpServers": {}\n}',
    },
    ...overrides,
  };
}
