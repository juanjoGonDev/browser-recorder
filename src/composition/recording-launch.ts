import { linuxDepsHint } from '../environment-setup/domain/linux-deps-hint.ts';
import type { BrowserLauncher } from '../recording-capture/application/ports/browser-launcher.ts';
import type { MonotonicClock } from '../recording-capture/application/ports/monotonic-clock.ts';
import {
  startRecording,
  type LiveRecording,
  type StartRecordingRequest,
} from '../recording-capture/application/recording-session.ts';
import type { LibraryService } from '../script-library/application/library-service.ts';
import type { BrowserChoice } from '../shared/domain/browser-choice.ts';
import type { CertificateAssignment } from '../shared/domain/certificate-assignment.ts';
import type { Recording } from '../shared/domain/recording.ts';
import type { LiveRecordingView } from '../tui/domain/app-views.ts';
import type { LaunchPlan, LaunchPlanner } from './browser-launch-plan.ts';
import type { CertificateWiring } from './certificate-vault-wiring.ts';
import {
  prepareRecordingCertificate,
  withCertificateAssignment,
  type PreparedRecordingCertificate,
} from './recording-certificate.ts';
import { toLiveRecordingView } from './recording-views.ts';
import {
  trackSavedCertificateRequests,
  type SavedCertificateRequests,
} from './saved-certificate-requests.ts';
import type { RelaunchNotice } from './relaunch-tui.ts';

export interface RecordingLaunchDeps {
  readonly library: LibraryService;
  readonly launcher: BrowserLauncher;
  readonly clock: MonotonicClock;
  readonly now: () => Date;
  readonly platform: string;
  readonly isHeadless: boolean;
  readonly planner: LaunchPlanner;
  readonly certificates: CertificateWiring;
  readonly relaunchNotice: RelaunchNotice;
}

export interface RecordingLaunchRequest {
  readonly name: string;
  readonly startUrl: string | null;
  readonly browser: BrowserChoice;
  readonly certificate?: CertificateAssignment | null;
}

export interface LaunchedRecording {
  readonly live: LiveRecording;
  readonly view: LiveRecordingView;
}

type ReadyCertificate = Extract<
  PreparedRecordingCertificate,
  { isReady: true }
>;

/** What a start carries besides the name: the certificate, if one was chosen. */
interface CertificateChoice {
  readonly choice: CertificateAssignment | null;
  readonly prepared: ReadyCertificate | null;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** Releasing is cleanup: it must never turn a good run into a failure. */
function releaseQuietly(plan: LaunchPlan): Promise<void> {
  return plan.release().catch(() => undefined);
}

function sessionRequest(
  draft: Recording,
  plan: LaunchPlan,
  certificate: CertificateChoice,
): StartRecordingRequest {
  const { prepared } = certificate;
  return {
    name: draft.name,
    slug: draft.slug,
    startUrl: draft.startUrl,
    browser: plan.choice,
    target: plan.target,
    ...(prepared === null ? {} : { clientCertificate: prepared.handoff }),
  };
}

/** A refused certificate stops here, before a draft or a browser exists. */
async function prepareCertificate(
  deps: RecordingLaunchDeps,
  choice: CertificateAssignment | null,
): Promise<CertificateChoice> {
  if (choice === null) return { choice, prepared: null };
  const { certificates } = deps;
  const prepared = await prepareRecordingCertificate(
    {
      vault: certificates.vault,
      tlsCheck: certificates.loadCheck,
      env: certificates.environment,
      messageContext: {
        platform: certificates.platform,
        vaultFolder: certificates.vaultFolder,
      },
      relaunchNotice: deps.relaunchNotice,
    },
    choice,
  );
  if (!prepared.isReady) throw new Error(prepared.message);
  return { choice, prepared };
}

function explainLaunchFailure(platform: string, message: string): string {
  const hint = linuxDepsHint(platform, message);
  return hint === null ? message : `${message}\n${hint}`;
}

/** One start in progress: the draft, its plan and the certificate chosen. */
interface Start {
  readonly deps: RecordingLaunchDeps;
  readonly draft: Recording;
  readonly plan: LaunchPlan;
  readonly certificate: CertificateChoice;
  /** Remembers what the library stored, for the notice after the save. */
  readonly saved: SavedCertificateRequests;
}

function launch(start: Start): Promise<LiveRecording> {
  const { deps, draft, plan, certificate, saved } = start;
  const { launcher, clock, now, isHeadless } = deps;
  return startRecording(
    {
      launcher,
      clock,
      now,
      isHeadless,
      sink: withCertificateAssignment(saved.sink, certificate.choice),
    },
    sessionRequest(draft, plan, certificate),
  );
}

function present(start: Start, live: LiveRecording): LiveRecordingView {
  const { deps, draft, plan, certificate, saved } = start;
  const caution = certificate.prepared?.warning ?? null;
  live.subscribe((update) => {
    if (update.isClosed) void releaseQuietly(plan);
  });
  return toLiveRecordingView(
    live,
    {
      stop: async () => {
        try {
          await live.stop();
        } finally {
          await releaseQuietly(plan);
        }
      },
      discard: async () => {
        try {
          await live.discard();
          await deps.library.remove(draft.slug);
        } finally {
          await releaseQuietly(plan);
        }
      },
      savedCertificateRequests: () => saved.current(),
    },
    caution === null ? plan.warnings : [...plan.warnings, caution],
  );
}

/**
 * Creates the draft, plans the browser and starts the session. Any failure
 * leaves no draft and no profile copy behind.
 */
export async function launchRecording(
  deps: RecordingLaunchDeps,
  request: RecordingLaunchRequest,
): Promise<LaunchedRecording> {
  const certificate = await prepareCertificate(
    deps,
    request.certificate ?? null,
  );
  const draft = await deps.library.createDraft(request.name, request.startUrl);
  let plan: LaunchPlan | null = null;
  try {
    plan = await deps.planner.forRecording(request.browser);
    const saved = trackSavedCertificateRequests({
      save: (recording) => deps.library.save(recording),
    });
    const start = { deps, draft, plan, certificate, saved };
    const live = await launch(start);
    return { live, view: present(start, live) };
  } catch (error) {
    if (plan !== null) await releaseQuietly(plan);
    await deps.library.remove(draft.slug).catch(() => undefined);
    throw new Error(explainLaunchFailure(deps.platform, describe(error)));
  }
}
