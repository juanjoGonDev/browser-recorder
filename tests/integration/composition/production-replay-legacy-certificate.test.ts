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
import { recordingOf } from '../../support/golden-recordings.ts';
import { createMemoryKeyStore } from '../../support/memory-certificate-vault.ts';
import { removeDirSync } from '../../support/remove-dir.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const LEGACY_FLAG = '--openssl-legacy-provider';
const LEGACY_P12 = path.resolve(
  import.meta.dirname,
  '../../fixtures/certificates/client-legacy.p12',
);
const LEGACY_PASSWORD = 'test-legacy';
const ORIGIN = 'https://127.0.0.1:9';

describe('browser-recorder replay of a legacy certificate through the production source', () => {
  let scratch = '';
  let options: Parameters<typeof createProductionServices>[0];
  const spawner = createFakeSpawner();

  beforeAll(async () => {
    scratch = createScratchDir('legacy-cli-');
    options = {
      paths: {
        ...resolveProductionPaths(import.meta.url),
        recordingsRoot: path.join(scratch, 'recordings'),
        appDataRoot: path.join(scratch, 'app-data'),
      },
      isHeadless: true,
      keyStore: createMemoryKeyStore(),
      spawner,
    };
    const services = createProductionServices(options);
    const folder = path.join(scratch, 'recordings', 'legacy');
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, 'recording.json'),
      JSON.stringify(
        recordingOf(
          [{ kind: 'goto', offsetMs: 0, pageId: 'page1', url: `${ORIGIN}/` }],
          { slug: 'legacy', name: 'legacy', startUrl: `${ORIGIN}/` },
        ),
      ),
    );
    const pending = await services.certificates.inspectImport({
      path: LEGACY_P12,
      password: LEGACY_PASSWORD,
    });
    const view = await services.certificates.commitImport(
      pending.token,
      'Legacy FNMT',
    );
    await services.library.assignCertificate('legacy', {
      id: view.id,
      origins: [ORIGIN],
    });
  });

  afterAll(() => {
    removeDirSync(scratch);
  });

  it('spawns the child with the legacy flag and never loads the file in the CLI process', async () => {
    const output = createFakeOutput();
    const exited = runCli(['replay', 'legacy', '--headless'], {
      tokenizer: { tokenize: tokenizeArgv },
      output,
      signals: createFakeSignals(),
      version: '0.0.0',
      createServices: () => createProductionReplayCommandServices(options),
    });
    await vi.waitFor(() => {
      expect(spawner.children).toHaveLength(1);
    });
    const [child] = spawner.children;
    child.stdout('::step 0 1\n::done 5\n');
    child.exit(0);
    expect(await exited).toBe(0);
    expect(output.stderr()).toBe('');
    expect(child.request.args[0]).toBe(LEGACY_FLAG);
  });
});
