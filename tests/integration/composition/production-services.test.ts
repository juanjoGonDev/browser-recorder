import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createProductionDeps,
  createProductionReplayCommandServices,
  createProductionServices,
  resolveProductionPaths,
} from '../../../src/composition/create-production-services.ts';
import { createMemoryKeyStore } from '../../support/memory-certificate-vault.ts';
import { IN_PAGE_BUNDLE_PATH } from '../../support/build-in-page-bundle.ts';

let scratch = '';

describe('src/composition/create-production-services.ts', () => {
  beforeAll(() => {
    scratch = mkdtempSync(path.join(tmpdir(), 'br-production-'));
  });

  afterAll(() => {
    rmSync(scratch, { recursive: true, force: true });
  });

  it('resolves the package and the tool-owned data folder from the module', () => {
    const paths = resolveProductionPaths(import.meta.url);
    expect(path.basename(paths.packageRoot)).toBe('browser-recorder');
    expect(paths.appDataRoot.endsWith('browser-recorder')).toBe(true);
    expect(paths.patchrightCliPath).toMatch(/patchright/);
  });

  it('composes services over the real adapters without touching a browser', async () => {
    const services = createProductionServices({
      paths: {
        ...resolveProductionPaths(import.meta.url),
        recordingsRoot: path.join(scratch, 'recordings'),
        inPageScriptPath: IN_PAGE_BUNDLE_PATH,
        appDataRoot: path.join(scratch, 'app-data'),
      },
      isHeadless: true,
      keyStore: createMemoryKeyStore(),
    });
    await expect(services.library.list()).resolves.toEqual([]);
    const options = await services.browsers.list();
    expect(options[0]?.browserId).toBe('bundled');
    await expect(services.persistActiveRecording()).resolves.toBeUndefined();
  });

  it('composes the replay command over the same adapters, on a temporary root', async () => {
    const recordingsRoot = path.join(scratch, 'cli-recordings');
    mkdirSync(path.join(recordingsRoot, 'demo'), { recursive: true });
    writeFileSync(
      path.join(recordingsRoot, 'demo', 'recording.json'),
      '{"nope":1}',
    );
    const services = createProductionReplayCommandServices({
      paths: {
        ...resolveProductionPaths(import.meta.url),
        recordingsRoot,
        inPageScriptPath: IN_PAGE_BUNDLE_PATH,
        appDataRoot: path.join(scratch, 'cli-app-data'),
      },
      isHeadless: true,
      keyStore: createMemoryKeyStore(),
    });
    await expect(services.listRecordings()).resolves.toStrictEqual([
      { slug: 'demo', name: null },
    ]);
    const first = services.now();
    expect(services.now()).toBeGreaterThanOrEqual(first);
  });

  it('wires a run log whose folders live inside each recording, never recreating one', async () => {
    const recordingsRoot = path.join(scratch, 'run-log-recordings');
    mkdirSync(path.join(recordingsRoot, 'demo'), { recursive: true });
    const deps = createProductionDeps({
      paths: {
        ...resolveProductionPaths(import.meta.url),
        recordingsRoot,
        inPageScriptPath: IN_PAGE_BUNDLE_PATH,
        appDataRoot: path.join(scratch, 'run-log-app-data'),
      },
      isHeadless: true,
      keyStore: createMemoryKeyStore(),
    });
    const folder = await deps.replay.runLog?.reserveRun('demo');
    expect(
      folder?.path.startsWith(path.join(recordingsRoot, 'demo', 'runs')),
    ).toBe(true);
    expect(existsSync(folder?.path ?? '')).toBe(true);
    expect(await deps.replay.runLog?.reserveRun('ghost')).toBeNull();
    expect(existsSync(path.join(recordingsRoot, 'ghost'))).toBe(false);
  });

  it('keeps the certificate vault under the app data folder, with the injected key store', async () => {
    const appDataRoot = path.join(scratch, 'vault-app-data');
    const keyStore = createMemoryKeyStore();
    const services = createProductionServices({
      paths: {
        ...resolveProductionPaths(import.meta.url),
        recordingsRoot: path.join(scratch, 'vault-recordings'),
        inPageScriptPath: IN_PAGE_BUNDLE_PATH,
        appDataRoot,
      },
      isHeadless: true,
      keyStore,
    });
    await expect(services.certificates.list()).resolves.toEqual([]);
    expect(keyStore.loadCalls()).toBe(0);
    const pending = await services.certificates.inspectImport({
      path: path.resolve('tests/fixtures/certificates/client-modern.p12'),
      password: 'test-modern',
    });
    await services.certificates.commitImport(pending.token, 'Fixture');
    const vaultFile = path.join(appDataRoot, 'certificates', 'vault.json');
    expect(existsSync(vaultFile)).toBe(true);
    expect(readFileSync(vaultFile, 'utf8')).not.toContain('test-modern');
    expect(keyStore.held()).not.toBeNull();
    const [listed] = await services.certificates.list();
    expect(listed).toMatchObject({ label: 'Fixture', status: 'valid' });
  });
});
