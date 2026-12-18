import type { LaunchedReplay } from '../../src/composition/launch-replay.ts';
import { createMcpRecorderTools } from '../../src/composition/mcp-recorder-tools.ts';
import type { LiveReplay } from '../../src/replay/application/replay-runner.ts';
import {
  createReplayProgress,
  type ReplayProgress,
} from '../../src/replay/domain/replay-progress.ts';
import type { LatestRun } from '../../src/replay-run-log/application/run-log-service.ts';
import type { Recording } from '../../src/shared/domain/recording.ts';
import type { FillValue } from '../../src/shared/domain/recording-inputs.ts';
import type { RecordingEvent } from '../../src/shared/domain/recording-event.ts';
import {
  ACCEPT_TARGET,
  clickAt,
  passwordFill,
  recordingWith,
  visibleIf,
} from './tui-fixtures.ts';

export const SECRET = 'hunter2-secret';
export const UNTYPED_TOKEN = 'session-never-typed-77';
export const FRAGMENT_TOKEN = 'fragment-never-typed-88';
export const NOW = new Date('2026-12-09T10:00:00.000Z');
export const SIGNAL = new AbortController().signal;

function typed(value: string): RecordingEvent {
  return {
    kind: 'fill',
    offsetMs: 500,
    pageId: 'page1',
    target: {
      locator: { kind: 'label', text: 'Search' },
      nth: null,
      framePath: [],
      description: 'Search',
    },
    value,
    isSensitive: false,
  };
}

export const RECORDING: Recording = {
  ...recordingWith([
    {
      kind: 'goto',
      offsetMs: 0,
      pageId: 'page1',
      url: `https://shop.test/search?q=${SECRET}&session=${UNTYPED_TOKEN}#access_token=${FRAGMENT_TOKEN}`,
    },
    typed(SECRET),
    passwordFill(800, 'p4ssw0rd-value'),
    clickAt(1000, 'Send'),
  ]),
  startUrl: `https://shop.test/start?token=${UNTYPED_TOKEN}#${FRAGMENT_TOKEN}`,
};

export const TEMPLATE_SECRET = 'tpl-secret-4411';

function sensitiveFill(value: FillValue): RecordingEvent {
  const fill = passwordFill(0, '');
  if (fill.kind !== 'fill') throw new Error('Expected a fill.');
  return { ...fill, value };
}

export const WORKFLOW_EVENTS: readonly RecordingEvent[] = [
  clickAt(0, 'Open'),
  visibleIf(
    100,
    [sensitiveFill({ kind: 'template', text: `${TEMPLATE_SECRET}-{pin}` })],
    [sensitiveFill({ kind: 'input', name: 'pin' })],
  ),
  {
    kind: 'repeat',
    offsetMs: 200,
    pageId: 'page1',
    until: {
      predicate: { kind: 'element', target: ACCEPT_TARGET, state: 'visible' },
      windowMs: 5000,
    },
    maxIterations: 3,
    ifExhausted: 'fail',
    body: [clickAt(300, 'Next month')],
  },
  {
    kind: 'pick-first',
    offsetMs: 400,
    pageId: 'page1',
    target: ACCEPT_TARGET,
    where: { kind: 'element', state: 'enabled' },
    action: { kind: 'fill', value: `${TEMPLATE_SECRET}-literal` },
    windowMs: 1000,
    maxCandidates: 5,
    ifNone: 'fail',
  },
];

export function guardedWorkflowRecording(): Recording {
  const events = WORKFLOW_EVENTS.map((event) =>
    event.kind === 'repeat' ? { ...event, retryWhen: event.until } : event,
  );
  return recordingWith(events);
}

export interface FakeLive {
  readonly launched: LaunchedReplay;
  finish(progress: Partial<ReplayProgress>): void;
  release(): void;
  readonly cancels: number[];
}

export function fakeLaunch(
  runDirectory: string | null = '/lib/checkout-flow/runs/R1',
  options: { readonly isReleasedByHand?: boolean } = {},
): FakeLive {
  let finish: (progress: ReplayProgress) => void = () => undefined;
  let progress = createReplayProgress([0, 0, 0, 0]);
  let release: () => void = () => undefined;
  const cancels: number[] = [];
  const listeners = new Set<(value: ReplayProgress) => void>();
  const finished = new Promise<ReplayProgress>((resolve) => {
    finish = resolve;
  });
  const byHand = new Promise<void>((resolve) => {
    release = resolve;
  });
  const publish = (next: ReplayProgress): void => {
    progress = next;
    listeners.forEach((listener) => {
      listener(next);
    });
  };
  const live: LiveReplay = {
    isSpawned: true,
    snapshot: () => progress,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    answerDialog: () => undefined,
    cancel: () => {
      cancels.push(1);
      const cancelled = {
        ...progress,
        status: 'cancelled' as const,
        pausedStep: null,
      };
      publish(cancelled);
      finish(cancelled);
      return Promise.resolve();
    },
    resume: () => {
      if (progress.pausedStep === null || progress.pausedStep === undefined) {
        return false;
      }
      publish({ ...progress, pausedStep: null });
      return true;
    },
    finished,
  };
  return {
    launched: {
      recording: RECORDING,
      live,
      warnings: ['The profile is copied.'],
      released:
        options.isReleasedByHand === true
          ? finished.then(() => byHand)
          : finished.then(() => undefined),
      runDirectory,
    },
    finish: (nextProgress) => {
      const next = { ...createReplayProgress([0, 0, 0, 0]), ...nextProgress };
      publish(next);
      finish(next);
    },
    release,
    cancels,
  };
}

export function tools(
  options: {
    readonly launch?: () => Promise<LaunchedReplay>;
    readonly latest?: LatestRun | null;
    readonly load?: () => Promise<Recording>;
    readonly clone?: (slug: string, name: string) => Promise<Recording>;
  } = {},
): {
  readonly tools: ReturnType<typeof createMcpRecorderTools>;
  readonly launches: unknown[];
} {
  const launches: unknown[] = [];
  const created = createMcpRecorderTools({
    library: {
      list: () =>
        Promise.resolve([
          {
            kind: 'valid',
            summary: {
              slug: 'checkout-flow',
              name: 'Checkout flow',
              startUrl: null,
              createdAt: '2026-10-05T12:30:00.000Z',
              durationMs: 60_000,
              stepCount: 4,
              browser: RECORDING.browser,
            },
          },
          { kind: 'invalid', slug: 'broken', reason: 'bad json' },
        ]),
      load: options.load ?? (() => Promise.resolve(RECORDING)),
      clone:
        options.clone ??
        ((slug, name) => Promise.resolve({ ...RECORDING, slug, name })),
    },
    launch: (slug, launchOptions, signal) => {
      launches.push({ slug, ...launchOptions, signal });
      return options.launch?.() ?? Promise.reject(new Error('no launch'));
    },
    inspect: () => Promise.reject(new Error('no inspection')),
    runLog: { latestRun: () => Promise.resolve(options.latest ?? null) },
    isHeadlessForced: false,
    now: () => NOW,
    today: () => '2026-12-09',
  });
  return { tools: created, launches };
}
