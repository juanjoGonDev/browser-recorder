// The only file that binds the fixed AIA port (29391, tests/support/aia-server.ts).
import { X509Certificate } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import tls from 'node:tls';
import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from 'vitest';
import { tokenizeArgv } from '../../../src/cli/adapters/tokenize-argv.ts';
import { runCli } from '../../../src/cli/application/run-cli.ts';
import { createClientCertificateSource } from '../../../src/composition/client-certificate-launch.ts';
import { createAppServices } from '../../../src/composition/create-app-services.ts';
import type { ComposedServices } from '../../../src/composition/create-app-services.ts';
import { createReplayCommandServices } from '../../../src/composition/create-replay-command-services.ts';
import {
  createProductionDeps,
  resolveProductionPaths,
} from '../../../src/composition/create-production-services.ts';
import {
  createServerTrust,
  type ServerTrust,
} from '../../../src/composition/server-trust-wiring.ts';
import type {
  ProcessSpawner,
  SpawnRequest,
} from '../../../src/replay/application/ports/process-spawner.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import { startAiaServer, type AiaServer } from '../../support/aia-server.ts';
import { BUNDLED_CHOICE } from '../../support/browser-fixtures.ts';
import { IN_PAGE_BUNDLE_PATH } from '../../support/build-in-page-bundle.ts';
import {
  createFakeOutput,
  createFakeSignals,
} from '../../support/cli-fakes.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { createMemoryKeyStore } from '../../support/memory-certificate-vault.ts';
import {
  certificateFixture,
  startMtlsServer,
  type TestTlsServer,
} from '../../support/mtls-server.ts';
import { removeDirSync } from '../../support/remove-dir.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const ROOT_FILE = 'aia-root.pem';
const CLIENT = { file: 'client-modern.p12', password: 'test-modern' } as const;
const CLIENT_CN = 'BROWSER RECORDER TEST - 00000000T';
const fingerprintOf = (pem: string | Buffer): string =>
  new X509Certificate(pem).fingerprint256;
const ROOT_PEM = certificateFixture(ROOT_FILE).toString('utf8');
const INTERMEDIATE_FINGERPRINT = fingerprintOf(
  certificateFixture('aia-intermediate.cer'),
);
const fingerprintSet = (pems: readonly string[]): Set<string> =>
  new Set(pems.map((pem) => fingerprintOf(pem)));

describe('server chain completion against a leaf-only mutual-TLS server (headless)', () => {
  let server: TestTlsServer;
  let aia: AiaServer;
  let scratch = '';
  let services: ComposedServices;
  let cliServices: ReturnType<typeof createReplayCommandServices>;
  let baseline: readonly string[] = [];
  let isRootInChild = true;
  const completions: (readonly string[])[] = [];
  let completionOverride:
    ((origins: readonly string[]) => Promise<readonly string[]>) | null = null;
  const warnings: Error[] = [];
  const onWarning = (warning: Error) => warnings.push(warning);

  const real = createServerTrust();
  /** The real completion, recorded; the control tests may replace it. */
  const serverTrust: ServerTrust = {
    complete: async (origins) => {
      const result = await (completionOverride ?? real.complete)(origins);
      completions.push(result);
      return result;
    },
    trust: real.trust,
  };

  /** The real spawner; the child trusts the root the way NODE_EXTRA_CA_CERTS would. */
  function spawnerFor(realSpawner: ProcessSpawner): ProcessSpawner {
    return {
      spawn: (request: SpawnRequest) =>
        realSpawner.spawn(
          isRootInChild
            ? {
                ...request,
                env: {
                  ...request.env,
                  NODE_EXTRA_CA_CERTS: path.resolve(
                    import.meta.dirname,
                    '../../fixtures/certificates',
                    ROOT_FILE,
                  ),
                },
              }
            : request,
        ),
    };
  }

  function writeRecording(slug: string): void {
    const folder = path.join(scratch, 'recordings', slug);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, 'recording.json'),
      JSON.stringify(
        recordingOf(
          [
            {
              kind: 'page-opened',
              pageId: 'page1',
              offsetMs: 0,
              openerPageId: null,
              cause: 'user',
              url: 'about:blank',
            },
            {
              kind: 'goto',
              pageId: 'page1',
              offsetMs: 10,
              url: `${server.origin}/`,
            },
          ],
          { slug, name: slug, startUrl: `${server.origin}/` },
        ),
      ),
    );
  }

  async function assigned(slug: string): Promise<void> {
    writeRecording(slug);
    const pending = await services.certificates.inspectImport({
      path: path.resolve(
        import.meta.dirname,
        '../../fixtures/certificates',
        CLIENT.file,
      ),
      password: CLIENT.password,
    });
    const view = await services.certificates.commitImport(pending.token, slug);
    await services.library.assignCertificate(slug, {
      id: view.id,
      origins: [server.origin],
    });
  }

  beforeAll(async () => {
    process.on('warning', onWarning);
    baseline = tls.getCACertificates('default');
    // Per thread: this worker verifies the probe's chain walk against the root.
    tls.setDefaultCACertificates([...baseline, ROOT_PEM]);
    aia = await startAiaServer();
    server = await startMtlsServer({
      server: { file: 'aia-server.p12', passphrase: 'test-aia-server' },
    });
    scratch = createScratchDir('aia-');
    const deps = createProductionDeps({
      paths: {
        ...resolveProductionPaths(import.meta.url),
        recordingsRoot: path.join(scratch, 'recordings'),
        inPageScriptPath: IN_PAGE_BUNDLE_PATH,
        appDataRoot: path.join(scratch, 'app-data'),
      },
      isHeadless: true,
      keyStore: createMemoryKeyStore(),
      serverTrust,
    });
    const replay = { ...deps.replay, spawner: spawnerFor(deps.replay.spawner) };
    services = createAppServices({ ...deps, replay });
    cliServices = createReplayCommandServices({
      library: deps.library,
      planner: deps.planner,
      installation: deps.installation,
      replay,
      certificates: createClientCertificateSource({
        vault: deps.certificates.vault,
        platform: deps.certificates.platform,
        vaultFolder: deps.certificates.vaultFolder,
        completeChains: serverTrust.complete,
      }),
      now: () => deps.clock.now(),
    });
    await assigned('chain-flow');
  });

  afterEach(() => {
    completionOverride = null;
    isRootInChild = true;
    tls.setDefaultCACertificates([...baseline, ROOT_PEM]);
    completions.length = 0;
  });

  afterAll(async () => {
    process.off('warning', onWarning);
    tls.setDefaultCACertificates(baseline);
    await services.persistActiveRecording();
    await server.close();
    await aia.close();
    removeDirSync(scratch);
  });

  it('replays through the TUI path: the AIA server is hit and the hand-off holds exactly the intermediate', async () => {
    const before = server.accepted.length;
    const live = await services.replay.start('chain-flow', RECORDED_TIMING);
    const view = await live.finished;
    expect(view.status).toBe('succeeded');
    expect(server.accepted.slice(before)).toContain(CLIENT_CN);
    expect(aia.requests.map((request) => request.url)).toContain(
      '/intermediate.cer',
    );
    expect(completions).toHaveLength(1);
    expect(fingerprintSet(completions[0] ?? [])).toEqual(
      new Set([INTERMEDIATE_FINGERPRINT]),
    );
  });

  it('replays through the command: stderr stays empty and no Node warning appears', async () => {
    const before = server.accepted.length;
    const output = createFakeOutput();
    const code = await runCli(['replay', 'chain-flow', '--headless'], {
      tokenizer: { tokenize: tokenizeArgv },
      output,
      signals: createFakeSignals(),
      version: '0.0.0',
      createServices: () => cliServices,
    });
    expect({ code, stderr: output.stderr() }).toEqual({ code: 0, stderr: '' });
    expect(output.stdout()).toContain('✔');
    expect(server.accepted.length).toBeGreaterThan(before);
    expect(warnings.map((warning) => warning.message)).toEqual([]);
  });

  // A failed chain check does not fail the replay: Patchright answers the page
  // with a 503. What it does prevent is the client certificate ever being sent,
  // so the server accepting nobody is the observable difference.
  it('sends no certificate when the completion finds nothing: the intermediate is what makes it pass', async () => {
    completionOverride = () => Promise.resolve([]);
    const before = server.accepted.length;
    const live = await services.replay.start('chain-flow', RECORDED_TIMING);
    await live.finished;
    expect(completions).toEqual([[]]);
    expect(server.accepted).toHaveLength(before);
  });

  it('adds nothing and sends no certificate when the root is trusted nowhere', async () => {
    isRootInChild = false;
    tls.setDefaultCACertificates(baseline);
    const before = server.accepted.length;
    const live = await services.replay.start('chain-flow', RECORDED_TIMING);
    await live.finished;
    expect(completions).toEqual([[]]);
    expect(server.accepted).toHaveLength(before);
  });

  it('records headlessly: the intermediate is trusted during the session and gone after', async () => {
    const before = server.accepted.length;
    const live = await services.recording.start({
      name: 'Live chain',
      startUrl: `${server.origin}/`,
      browser: BUNDLED_CHOICE,
      certificate: await certificateChoice(),
    });
    const during = fingerprintSet(tls.getCACertificates('default'));
    expect(during.has(INTERMEDIATE_FINGERPRINT)).toBe(true);
    await vi.waitFor(() => {
      expect(server.accepted.length).toBeGreaterThan(before);
    });
    await live.stop();
    const after = fingerprintSet(tls.getCACertificates('default'));
    expect(after.has(INTERMEDIATE_FINGERPRINT)).toBe(false);
    expect(after).toEqual(fingerprintSet([...baseline, ROOT_PEM]));
    expect(
      readFileSync(
        path.join(scratch, 'recordings', 'live-chain', 'recording.json'),
        'utf8',
      ),
    ).toContain(server.origin);
  });

  async function certificateChoice() {
    const [entry] = await services.library.list();
    if (entry.kind !== 'valid' || entry.certificate === undefined) {
      throw new Error('the fixture recording lost its certificate');
    }
    return { id: entry.certificate.id, origins: [server.origin] };
  }
});
