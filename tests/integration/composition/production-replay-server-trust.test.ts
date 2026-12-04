import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { tokenizeArgv } from '../../../src/cli/adapters/tokenize-argv.ts';
import { runCli } from '../../../src/cli/application/run-cli.ts';
import {
  createProductionReplayCommandServices,
  createProductionServices,
  resolveProductionPaths,
} from '../../../src/composition/create-production-services.ts';
import { createFakeSpawner } from '../../support/composition-fakes.ts';
import {
  createFakeOutput,
  createFakeSignals,
} from '../../support/cli-fakes.ts';
import {
  createFakeServerTrust,
  type FakeServerTrustOptions,
} from '../../support/fake-server-trust.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { createMemoryKeyStore } from '../../support/memory-certificate-vault.ts';
import { removeDirSync } from '../../support/remove-dir.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const MODERN_P12 = path.resolve(
  import.meta.dirname,
  '../../fixtures/certificates/client-modern.p12',
);
const ORIGIN = 'https://127.0.0.1:9';

describe('browser-recorder replay command server trust', () => {
  let scratch = '';
  let paths: Parameters<typeof createProductionServices>[0]['paths'];
  const keyStore = createMemoryKeyStore();

  async function seed(slug: string, isAssigned: boolean): Promise<void> {
    const folder = path.join(scratch, 'recordings', slug);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, 'recording.json'),
      JSON.stringify(
        recordingOf(
          [{ kind: 'goto', offsetMs: 0, pageId: 'page1', url: `${ORIGIN}/` }],
          { slug, name: slug, startUrl: `${ORIGIN}/` },
        ),
      ),
    );
    if (!isAssigned) return;
    const services = createProductionServices({
      paths,
      isHeadless: true,
      keyStore,
    });
    const pending = await services.certificates.inspectImport({
      path: MODERN_P12,
      password: 'test-modern',
    });
    const view = await services.certificates.commitImport(
      pending.token,
      `cert ${slug}`,
    );
    await services.library.assignCertificate(slug, {
      id: view.id,
      origins: [ORIGIN],
    });
  }

  beforeAll(async () => {
    scratch = createScratchDir('server-trust-cli-');
    paths = {
      ...resolveProductionPaths(import.meta.url),
      recordingsRoot: path.join(scratch, 'recordings'),
      appDataRoot: path.join(scratch, 'app-data'),
    };
    await seed('assigned', true);
    await seed('plain', false);
  });

  afterAll(() => {
    removeDirSync(scratch);
  });

  async function replay(slug: string, trust: FakeServerTrustOptions) {
    const spawner = createFakeSpawner();
    const serverTrust = createFakeServerTrust(trust);
    const output = createFakeOutput();
    const exited = runCli(['replay', slug, '--headless'], {
      tokenizer: { tokenize: tokenizeArgv },
      output,
      signals: createFakeSignals(),
      version: '0.0.0',
      createServices: () =>
        createProductionReplayCommandServices({
          paths,
          isHeadless: true,
          keyStore,
          spawner,
          serverTrust,
        }),
    });
    await vi.waitFor(() => {
      expect(spawner.children).toHaveLength(1);
    });
    const [child] = spawner.children;
    child.stdout('::step 0 1\n::done 5\n');
    child.exit(0);
    return { exitCode: await exited, output, child, serverTrust };
  }

  it('completes the assigned origins and passes the PEMs to the script', async () => {
    const { exitCode, child, serverTrust } = await replay('assigned', {
      result: ['PEM-ONE'],
    });
    expect(exitCode).toBe(0);
    expect(serverTrust.completeCalls).toEqual([[ORIGIN]]);
    const line = JSON.parse(child.stdin[0] ?? '{}') as {
      certificate: { extraCaCertificates: string[] };
    };
    expect(line.certificate.extraCaCertificates).toEqual(['PEM-ONE']);
  });

  it('keeps stderr empty and exits 0 when the completion rejects', async () => {
    const { exitCode, output, child, serverTrust } = await replay('assigned', {
      shouldReject: true,
    });
    expect(serverTrust.completeCalls).toHaveLength(1);
    expect(exitCode).toBe(0);
    expect(output.stderr()).toBe('');
    const line = JSON.parse(child.stdin[0] ?? '{}') as {
      certificate: { extraCaCertificates: string[] };
    };
    expect(line.certificate.extraCaCertificates).toEqual([]);
  });

  it('never completes for a recording without a certificate', async () => {
    const { exitCode, serverTrust } = await replay('plain', {
      result: ['PEM-ONE'],
    });
    expect(exitCode).toBe(0);
    expect(serverTrust.completeCalls).toEqual([]);
  });
});
