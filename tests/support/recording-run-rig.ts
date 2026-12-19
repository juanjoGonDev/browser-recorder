import { vi } from 'vitest';
import type {
  BrowserSession,
  LaunchOptions,
  LaunchTarget,
  SessionSignal,
} from '../../src/recording-capture/application/ports/browser-launcher.ts';
import type { LaunchTargetRenewer } from '../../src/recording-capture/application/ports/launch-target-renewer.ts';
import type {
  LiveRecording,
  RecordingUpdate,
} from '../../src/recording-capture/application/recording-session.ts';
import type {
  StartRecordingDeps,
  StartRecordingRequest,
} from '../../src/recording-capture/application/recording-contracts.ts';
import { startRecording } from '../../src/recording-capture/application/recording-session.ts';
import type { ClientCertificateHandoff } from '../../src/shared/domain/client-certificate.ts';
import type { Recording } from '../../src/shared/domain/recording.ts';
import { BRAVE_CHOICE, BRAVE_TARGET } from './browser-fixtures.ts';
import { createFakeClock } from './fake-clock.ts';
import type { FakeClock } from './fake-clock.ts';

export const START_MS = 5000;
export const DEBOUNCE_MS = 250;

export interface FakeBrowser extends BrowserSession {
  emit(signal: SessionSignal): void;
  readonly flushPendingSignals: ReturnType<typeof vi.fn<() => Promise<void>>>;
  readonly respond: ReturnType<typeof vi.fn<BrowserSession['respondToDialog']>>;
  readonly close: ReturnType<typeof vi.fn<() => Promise<void>>>;
}

export function createFakeBrowser(): FakeBrowser {
  let listener: (signal: SessionSignal) => void = () => undefined;
  const respond = vi.fn<BrowserSession['respondToDialog']>(() =>
    Promise.resolve(),
  );
  const flushPendingSignals = vi.fn<() => Promise<void>>(() =>
    Promise.resolve(),
  );
  return {
    onSignal: (next) => {
      listener = next;
    },
    emit: (signal) => {
      listener(signal);
    },
    flushPendingSignals,
    respond,
    respondToDialog: respond,
    close: vi.fn(() => Promise.resolve()),
  };
}

export interface FakeLauncher {
  readonly launcher: {
    launch(options: LaunchOptions): Promise<BrowserSession>;
  };
  /** Every launch, in order. */
  readonly launches: LaunchOptions[];
  /** Every browser handed out, in order; the last one is the live one. */
  readonly browsers: FakeBrowser[];
  /** The next launch rejects with this error, once. */
  failNextLaunch(error: Error): void;
}

export function createFakeLauncher(): FakeLauncher {
  const launches: LaunchOptions[] = [];
  const browsers: FakeBrowser[] = [];
  let nextError: Error | null = null;
  return {
    launches,
    browsers,
    failNextLaunch: (error) => {
      nextError = error;
    },
    launcher: {
      launch: (options) => {
        launches.push(options);
        if (nextError !== null) {
          const error = nextError;
          nextError = null;
          return Promise.reject(error);
        }
        const browser = createFakeBrowser();
        browsers.push(browser);
        return Promise.resolve(browser);
      },
    },
  };
}

export interface FakeRenewer extends LaunchTargetRenewer {
  /** How many times `renew()` was called, failed calls included. */
  readonly renewCount: () => number;
  /** The target each successful renew handed out. */
  readonly targets: readonly LaunchTarget[];
  /** The next renew rejects with this error, once. */
  failNextRenew(error: Error): void;
  /** Warnings the next successful renewal returns. */
  setWarnings(warnings: readonly string[]): void;
}

export function createFakeRenewer(
  targetFor: (renewal: number) => LaunchTarget = (renewal) => ({
    ...BRAVE_TARGET,
    userDataDir: `${BRAVE_TARGET.userDataDir}/renewal-${String(renewal)}`,
  }),
): FakeRenewer {
  const targets: LaunchTarget[] = [];
  let count = 0;
  let nextError: Error | null = null;
  let nextWarnings: readonly string[] = [];
  return {
    targets,
    renewCount: () => count,
    release: () => Promise.resolve(),
    failNextRenew: (error) => {
      nextError = error;
    },
    setWarnings: (warnings) => {
      nextWarnings = [...warnings];
    },
    renew: () => {
      count += 1;
      if (nextError !== null) {
        const error = nextError;
        nextError = null;
        return Promise.reject(error);
      }
      const target = targetFor(count);
      targets.push(target);
      const warnings = nextWarnings;
      nextWarnings = [];
      return Promise.resolve({ target, warnings });
    },
  };
}

export interface Harness {
  readonly browser: FakeBrowser;
  readonly fake: FakeLauncher;
  readonly renewer: FakeRenewer;
  readonly clock: FakeClock;
  readonly saves: Recording[];
  readonly launches: LaunchOptions[];
  readonly failures: { didFailNext: boolean };
  readonly updates: RecordingUpdate[];
  readonly live: LiveRecording;
}

type SaveFailures = { didFailNext: boolean };

function createRecordingSink(
  saves: Recording[],
  failures: SaveFailures,
): StartRecordingDeps['sink'] {
  return {
    save: (recording) => {
      if (failures.didFailNext) {
        failures.didFailNext = false;
        return Promise.reject(new Error('disk full'));
      }
      saves.push(recording);
      return Promise.resolve();
    },
  };
}

function createStartRequest(
  startUrl: string | null,
  clientCertificate?: ClientCertificateHandoff,
): StartRecordingRequest {
  return {
    name: 'Checkout flow',
    slug: 'checkout-flow',
    startUrl,
    browser: BRAVE_CHOICE,
    target: BRAVE_TARGET,
    ...(clientCertificate === undefined ? {} : { clientCertificate }),
  };
}

/** Starts one recording over fakes; saves land in `saves` in write order. */
export async function begin(
  startUrl: string | null = null,
  isHeadless?: boolean,
  clientCertificate?: ClientCertificateHandoff,
): Promise<Harness> {
  const fake = createFakeLauncher();
  const renewer = createFakeRenewer();
  const clock = createFakeClock(START_MS);
  const saves: Recording[] = [];
  const failures = { didFailNext: false };
  const deps: StartRecordingDeps = {
    launcher: fake.launcher,
    renewer,
    clock,
    sink: createRecordingSink(saves, failures),
    now: () => new Date('2026-03-04T05:06:07.000Z'),
    ...(isHeadless === undefined ? {} : { isHeadless }),
  };
  const live = await startRecording(
    deps,
    createStartRequest(startUrl, clientCertificate),
  );
  const updates: RecordingUpdate[] = [];
  live.subscribe((update) => updates.push(update));
  const browser = fake.browsers.at(0);
  if (browser === undefined)
    throw new Error('The fake launcher made no browser');
  return {
    browser,
    fake,
    renewer,
    clock,
    saves,
    launches: fake.launches,
    failures,
    updates,
    live,
  };
}
