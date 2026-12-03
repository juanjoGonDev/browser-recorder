import { readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import https from 'node:https';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import type { TLSSocket } from 'node:tls';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { tokenizeArgv } from '../../../src/cli/adapters/tokenize-argv.ts';
import { runCli } from '../../../src/cli/application/run-cli.ts';
import { createAppServices } from '../../../src/composition/create-app-services.ts';
import type { ComposedServices } from '../../../src/composition/create-app-services.ts';
import { createClientCertificateSource } from '../../../src/composition/client-certificate-launch.ts';
import { createReplayCommandServices } from '../../../src/composition/create-replay-command-services.ts';
import {
  createProductionDeps,
  resolveProductionPaths,
} from '../../../src/composition/create-production-services.ts';
import type {
  ProcessSpawner,
  SpawnRequest,
} from '../../../src/replay/application/ports/process-spawner.ts';
import { RECORDED_TIMING } from '../../../src/shared/domain/replay-timing.ts';
import type { ReplayView } from '../../../src/tui/domain/app-views.ts';
import { IN_PAGE_BUNDLE_PATH } from '../../support/build-in-page-bundle.ts';
import {
  createFakeOutput,
  createFakeSignals,
} from '../../support/cli-fakes.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { createMemoryKeyStore } from '../../support/memory-certificate-vault.ts';
import { removeDirSync } from '../../support/remove-dir.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const FIXTURES = path.resolve(
  import.meta.dirname,
  '../../fixtures/certificates',
);
const CLIENT_CN = 'BROWSER RECORDER TEST - 00000000T';
const LEGACY_FLAG = '--openssl-legacy-provider';
const MODERN = { file: 'client-modern.p12', password: 'test-modern' } as const;
const LEGACY = { file: 'client-legacy.p12', password: 'test-legacy' } as const;
const PLAIN_EVENTS_URL = (origin: string) =>
  [
    {
      kind: 'page-opened',
      pageId: 'page1',
      offsetMs: 0,
      openerPageId: null,
      cause: 'user',
      url: 'about:blank',
    },
    { kind: 'goto', pageId: 'page1', offsetMs: 10, url: `${origin}/` },
  ] as const;

function fixture(name: string): Buffer {
  return readFileSync(path.join(FIXTURES, name));
}

/** A mutual-TLS server that logs the common name of every client certificate it accepts. */
function startMtlsServer(): Promise<{
  origin: string;
  accepted: string[];
  close(): Promise<void>;
}> {
  const accepted: string[] = [];
  const server = https.createServer(
    {
      pfx: fixture('server.p12'),
      passphrase: 'test-server',
      ca: fixture('ca.pem'),
      requestCert: true,
      rejectUnauthorized: true,
    },
    (request, response) => {
      const peer = (request.socket as TLSSocket).getPeerCertificate();
      accepted.push(String(peer.subject.CN));
      response.setHeader('content-type', 'text/html');
      response.end('<!doctype html><title>mtls</title><p>hello</p>');
    },
  );
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        origin: `https://127.0.0.1:${String(port)}`,
        accepted,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => {
              done();
            });
            server.closeAllConnections();
          }),
      });
    });
  });
}

describe('mutual-TLS replay with a vault certificate (headless, memory key store)', () => {
  let server: Awaited<ReturnType<typeof startMtlsServer>>;
  let scratch = '';
  let recordingsRoot = '';
  let appDataRoot = '';
  let services: ComposedServices;
  const spawns: SpawnRequest[] = [];
  const certificateIds: Record<string, string> = {};
  let cliServices: ReturnType<typeof createReplayCommandServices>;

  /** The real spawner, trusting the test CA the way a user's NODE_EXTRA_CA_CERTS would. */
  function recordingSpawner(real: ProcessSpawner): ProcessSpawner {
    return {
      spawn(request) {
        spawns.push(request);
        return real.spawn({
          ...request,
          env: {
            ...request.env,
            NODE_EXTRA_CA_CERTS: path.join(FIXTURES, 'ca.pem'),
          },
        });
      },
    };
  }

  function writeRecording(slug: string): void {
    const folder = path.join(recordingsRoot, slug);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, 'recording.json'),
      JSON.stringify(
        recordingOf([...PLAIN_EVENTS_URL(server.origin)], {
          slug,
          name: slug,
          startUrl: `${server.origin}/`,
        }),
      ),
    );
  }

  async function importAndAssign(
    slug: string,
    kind: typeof MODERN | typeof LEGACY,
  ): Promise<void> {
    writeRecording(slug);
    const pending = await services.certificates.inspectImport({
      path: path.join(FIXTURES, kind.file),
      password: kind.password,
    });
    const view = await services.certificates.commitImport(
      pending.token,
      `Fixture ${kind.file}`,
    );
    certificateIds[slug] = view.id;
    await services.library.assignCertificate(slug, {
      id: view.id,
      origins: [server.origin],
    });
  }

  beforeAll(async () => {
    server = await startMtlsServer();
    // Inside the repository so the generated script resolves `patchright`.
    scratch = createScratchDir('mtls-');
    recordingsRoot = path.join(scratch, 'recordings');
    appDataRoot = path.join(scratch, 'app-data');
    const deps = createProductionDeps({
      paths: {
        ...resolveProductionPaths(import.meta.url),
        recordingsRoot,
        inPageScriptPath: IN_PAGE_BUNDLE_PATH,
        appDataRoot,
      },
      isHeadless: true,
      keyStore: createMemoryKeyStore(),
    });
    const replay = {
      ...deps.replay,
      spawner: recordingSpawner(deps.replay.spawner),
    };
    // This worker has no legacy provider; the replay child that really opens the
    // certificate is started with it, so only the parent pre-check is stood in.
    const certificates = {
      ...deps.certificates,
      loadCheck: { check: () => null },
    };
    services = createAppServices({ ...deps, replay, certificates });
    cliServices = createReplayCommandServices({
      library: deps.library,
      planner: deps.planner,
      installation: deps.installation,
      replay,
      certificates: createClientCertificateSource({
        vault: certificates.vault,
        loadCheck: certificates.loadCheck,
        platform: certificates.platform,
        vaultFolder: certificates.vaultFolder,
      }),
      now: () => deps.clock.now(),
    });
    await importAndAssign('modern-flow', MODERN);
    await importAndAssign('legacy-flow', LEGACY);
    writeRecording('plain-flow');
  });

  afterAll(async () => {
    await server.close();
    removeDirSync(scratch);
  });

  async function replayThroughTui(slug: string): Promise<ReplayView> {
    const live = await services.replay.start(slug, RECORDED_TIMING);
    return live.finished;
  }

  async function replayThroughCommand(slug: string) {
    const output = createFakeOutput();
    const code = await runCli(['replay', slug, '--headless'], {
      tokenizer: { tokenize: tokenizeArgv },
      output,
      signals: createFakeSignals(),
      version: '0.0.0',
      createServices: () => cliServices,
    });
    return { code, stdout: output.stdout(), stderr: output.stderr() };
  }

  it('replays a modern certificate through the TUI launch path with exactly one child', async () => {
    const before = spawns.length;
    const view = await replayThroughTui('modern-flow');
    expect(view.status).toBe('succeeded');
    expect(server.accepted).toContain(CLIENT_CN);
    expect(spawns).toHaveLength(before + 1);
    expect(spawns.at(-1)?.args.at(-1)).toMatch(/modern-flow[\\/]script\.mjs$/u);
  });

  it('replays a legacy certificate through the TUI launch path, loading it with the provider flag', async () => {
    const before = server.accepted.length;
    const view = await replayThroughTui('legacy-flow');
    expect(view.status).toBe('succeeded');
    expect(server.accepted.length).toBeGreaterThan(before);
    expect(spawns.at(-1)?.args[0]).toBe(LEGACY_FLAG);
  });

  it('replays modern and legacy certificates through the replay command', async () => {
    for (const slug of ['modern-flow', 'legacy-flow']) {
      const before = server.accepted.length;
      const run = await replayThroughCommand(slug);
      expect(run).toMatchObject({ code: 0, stderr: '' });
      expect(run.stdout).toContain('✔');
      expect(server.accepted.length).toBeGreaterThan(before);
    }
  });

  it('fails without a certificate: the server never accepts the connection', async () => {
    const before = server.accepted.length;
    const spawnsBefore = spawns.length;
    const view = await replayThroughTui('plain-flow');
    expect(view.status).toBe('failed');
    expect(server.accepted).toHaveLength(before);
    expect(spawns).toHaveLength(spawnsBefore + 1);
    expect(spawns.at(-1)?.args).toHaveLength(1);
  });

  it('keeps the passphrase, the pfx and the subject out of argv, env and every file on disk', () => {
    const secrets = [
      MODERN.password,
      LEGACY.password,
      fixture(MODERN.file).toString('base64'),
      fixture(LEGACY.file).toString('base64'),
      CLIENT_CN,
    ];
    const launched = JSON.stringify(spawns);
    const written = filesUnder(scratch)
      .filter((file) => !file.includes(`${path.sep}profiles${path.sep}`))
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    for (const secret of secrets) {
      expect(launched).not.toContain(secret);
      expect(written).not.toContain(secret);
    }
    expect(
      filesUnder(scratch).some((file) => file.endsWith('vault.json')),
    ).toBe(true);
  });
});

function filesUnder(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(folder, entry.name);
    return entry.isDirectory() ? filesUnder(full) : [full];
  });
}
