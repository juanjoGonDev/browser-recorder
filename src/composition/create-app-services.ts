import type { BrowserInstallation } from '../environment-setup/application/ports/browser-installation.ts';
import { ensureBrowser } from '../environment-setup/application/ensure-browser.ts';
import type { BrowserLauncher } from '../recording-capture/application/ports/browser-launcher.ts';
import type { MonotonicClock } from '../recording-capture/application/ports/monotonic-clock.ts';
import type { LiveRecording } from '../recording-capture/application/recording-session.ts';
import type { LiveReplay } from '../replay/application/replay-runner.ts';
import type { LibraryService } from '../script-library/application/library-service.ts';
import { parseRecording } from '../script-library/domain/parse-recording.ts';
import { validateName } from '../script-library/domain/validate-name.ts';
import { validateStartUrl } from '../script-library/domain/validate-start-url.ts';
import type { Recording } from '../shared/domain/recording.ts';
import type { ResolvedInputs } from '../shared/domain/recording-inputs.ts';
import type { ReplayTiming } from '../shared/domain/replay-timing.ts';
import type { AppServices } from '../tui/application/ports/app-services.ts';
import type {
  EnvironmentView,
  LibraryCertificateView,
  LibraryEntryView,
} from '../tui/domain/app-views.ts';
import type { LaunchPlanner } from './browser-launch-plan.ts';
import type { BrowserViews } from './browser-views.ts';
import {
  createCertificateServices,
  type CertificateServices,
} from './certificate-app-services.ts';
import type { CertificateWiring } from './certificate-vault-wiring.ts';
import { createClientCertificateSource } from './client-certificate-launch.ts';
import {
  launchRecording,
  type RecordingLaunchRequest,
} from './recording-launch.ts';
import type { RelaunchNotice } from './relaunch-tui.ts';
import { launchReplay, replayDay, type ReplayDeps } from './launch-replay.ts';
import { launchInspection, type InspectLaunch } from './inspect-launch.ts';
import { createNodeScriptFiles } from './node-script-files.ts';
import { createPreviewRuns } from './preview-result.ts';
import { abortableSpawner } from './mcp-one-shot-replay.ts';
import { toLiveReplayView } from './replay-views.ts';
import type { ServerTrust } from './server-trust-wiring.ts';

export interface AppServicesDeps {
  readonly library: LibraryService;
  readonly launcher: BrowserLauncher;
  readonly clock: MonotonicClock;
  readonly now: () => Date;
  readonly installation: BrowserInstallation;
  /** `process.platform`, injected so the Linux hint is testable. */
  readonly platform: string;
  /** Opens no browser window (tests, automation). */
  readonly isHeadless: boolean;
  readonly replay: ReplayDeps;
  readonly planner: LaunchPlanner;
  readonly browserViews: BrowserViews;
  /** Deletes the profile copies a crashed run left behind. */
  readonly sweepStaleSessions: () => Promise<void>;
  /** The certificate vault, shared by the TUI services and every launch. */
  readonly certificates: CertificateWiring;
  /** Explains a legacy-provider failure after a failed relaunch. */
  readonly relaunchNotice: RelaunchNotice;
  /** Completes server chains for certificate launches only. */
  readonly serverTrust: ServerTrust;
  /** The MCP screen, over the files the MCP server reads at every call. */
  readonly mcp: AppServices['mcp'];
}

/** `AppServices` plus what the entry point needs when the process is cut short. */
export interface ComposedServices extends AppServices {
  /** Saves the live recording and cancels the live replay; never rejects. */
  persistActiveRecording(): Promise<void>;
}

/** The loader's own verdict on a recording, as text. */
function checkRecording(recording: Recording): string | null {
  try {
    parseRecording(recording);
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const INSTALLING_MESSAGE =
  'Chromium is not installed yet; installing it now (one time, about 150 MB)...';

function toEntryView(
  listing: Awaited<ReturnType<LibraryService['list']>>[number],
  certificate: LibraryCertificateView | undefined,
): LibraryEntryView {
  if (listing.kind === 'invalid') return listing;
  const { slug, name, createdAt, durationMs, stepCount, browser } =
    listing.summary;
  return {
    kind: 'valid',
    slug,
    name,
    createdAt,
    durationMs,
    stepCount,
    browser,
    ...(certificate === undefined ? {} : { certificate }),
  };
}

/** Adapts every feature use case to what the TUI asks of `AppServices`. */
export function createAppServices(deps: AppServicesDeps): ComposedServices {
  return new Composition(deps).services();
}

class Composition {
  private readonly deps: AppServicesDeps;
  private readonly certificateServices: CertificateServices;
  private active: LiveRecording | null = null;
  private activeReplay: LiveReplay | null = null;
  private readonly previews = createPreviewRuns((run, signal) =>
    this.inspectPreview(run, signal),
  );

  constructor(deps: AppServicesDeps) {
    this.deps = deps;
    this.certificateServices = createCertificateServices({
      vault: deps.certificates.vault,
      library: deps.library,
      platform: deps.certificates.platform,
      vaultFolder: deps.certificates.vaultFolder,
      now: () => deps.clock.now(),
    });
    void deps.sweepStaleSessions().catch(() => undefined);
  }

  services(): ComposedServices {
    const { library } = this.deps;
    const vault = this.certificateServices;
    return {
      environment: {
        ensureBrowser: (onLine) => this.ensureBrowser(onLine),
      },
      library: {
        list: () => this.listEntries(),
        load: (slug) => library.load(slug),
        openForEdit: (slug) => library.openForEdit(slug),
        saveSteps: (opened, steps) => library.saveSteps(opened, steps),
        check: checkRecording,
        validateName,
        validateStartUrl,
        rename: async (slug, name) => {
          await library.rename(slug, name);
        },
        changeBrowser: async (slug, choice) => {
          await library.changeBrowser(slug, choice);
        },
        remove: (slug) => library.remove(slug),
        assignCertificate: vault.assignCertificate,
        suggestedOrigins: vault.suggestedOrigins,
      },
      certificates: vault.certificates,
      browsers: { list: () => this.deps.browserViews.options() },
      recording: {
        start: (request) => this.startRecording(request),
      },
      replay: {
        start: (slug, timing, inputs) => this.startReplay(slug, timing, inputs),
        preview: (recording, index, signal) =>
          this.previews.run(recording, index, signal),
        today: () => replayDay(this.deps.replay.parentEnv),
      },
      mcp: this.deps.mcp,
      persistActiveRecording: () => this.persistActiveRecording(),
    };
  }

  private ensureBrowser(
    onLine: (line: string) => void,
  ): Promise<EnvironmentView> {
    return ensureBrowser({
      installation: this.deps.installation,
      platform: this.deps.platform,
      onEvent: (event) => {
        onLine(event.kind === 'missing' ? INSTALLING_MESSAGE : event.line);
      },
    }).then(async (result) =>
      result.kind === 'ready'
        ? { ...result, browsers: await this.deps.browserViews.labels() }
        : result,
    );
  }

  private launchDeps(): Parameters<typeof launchReplay>[0] {
    const { library, planner, installation, replay, certificates } = this.deps;
    return {
      library,
      planner,
      installation,
      replay,
      certificates: createClientCertificateSource({
        vault: certificates.vault,
        platform: certificates.platform,
        vaultFolder: certificates.vaultFolder,
        completeChains: this.deps.serverTrust.complete,
      }),
    };
  }

  private inspectPreview(run: InspectLaunch, signal: AbortSignal) {
    const deps = this.launchDeps();
    const spawner = abortableSpawner(deps.replay.spawner, signal);
    const replay = { ...deps.replay, spawner };
    const files = createNodeScriptFiles(this.deps.now);
    return launchInspection({ ...deps, replay }, run, files);
  }

  private async listEntries(): Promise<readonly LibraryEntryView[]> {
    const listings = await this.deps.library.list();
    const certificates =
      await this.certificateServices.joinCertificates(listings);
    return listings.map((listing) =>
      toEntryView(
        listing,
        listing.kind === 'valid'
          ? certificates.get(listing.summary.slug)
          : undefined,
      ),
    );
  }

  private async startRecording(request: RecordingLaunchRequest) {
    const { live, view } = await launchRecording(this.deps, request);
    this.active = live;
    live.subscribe((update) => {
      if (update.isClosed && this.active === live) this.active = null;
    });
    return view;
  }

  private async startReplay(
    slug: string,
    timing: ReplayTiming,
    inputs?: ResolvedInputs,
  ) {
    const { isHeadless } = this.deps;
    const { live, warnings, runDirectory } = await launchReplay(
      this.launchDeps(),
      slug,
      {
        timing,
        isHeadless,
        canAskDialogs: true,
        ...(inputs === undefined ? {} : { inputs }),
      },
    );
    this.trackReplay(live);
    return toLiveReplayView(live, warnings, runDirectory);
  }

  private trackReplay(live: LiveReplay): void {
    this.activeReplay = live;
    void live.finished.then(() => {
      if (this.activeReplay === live) this.activeReplay = null;
    });
  }

  /** Saves the recording and cancels the replay: each writes its own record. */
  private async persistActiveRecording(): Promise<void> {
    const recording = this.active;
    const replay = this.activeReplay;
    this.active = null;
    this.activeReplay = null;
    await Promise.all([
      recording?.stop().catch(() => undefined),
      replay?.cancel().catch(() => undefined),
      this.previews.stop(),
    ]);
  }
}
