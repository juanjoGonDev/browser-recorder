import {
  chmodSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';

import { createNodeClientStore } from '../../../src/mcp-server/adapters/node-client-store.ts';
import {
  identifyClient,
  toggleGrant,
} from '../../../src/mcp-server/domain/client-permissions.ts';
import { atomicWriteFile } from '../../../src/script-library/adapters/atomic-write-file.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const NOW = '2026-12-09T10:00:00.000Z';

describe('src/mcp-server/adapters/node-client-store.ts', () => {
  let folder: string;
  let file: string;

  beforeEach(() => {
    folder = path.join(createScratchDir('mcp-clients-'), 'mcp');
    file = path.join(folder, 'clients.json');
  });

  const store = () =>
    createNodeClientStore({ folder, atomicWrite: atomicWriteFile });
  /** Short waits, so a lock that never frees fails the test fast. */
  const quickStore = () =>
    createNodeClientStore({
      folder,
      atomicWrite: atomicWriteFile,
      lockTiming: { retryMs: 5, staleMs: 1000, timeoutMs: 200 },
    });

  it('reads no client before anything was stored', async () => {
    await expect(store().read()).resolves.toStrictEqual([]);
    expect(existsSync(folder)).toBe(false);
  });

  it('creates its folder and keeps what an update wrote', async () => {
    const written = await store().update((clients) =>
      identifyClient(clients, 'cursor', NOW),
    );

    expect(written).toMatchObject([{ key: 'cursor', status: 'pending' }]);
    await expect(store().read()).resolves.toStrictEqual(written);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({
      version: 1,
    });
  });

  it('applies each update to what the file holds now', async () => {
    const first = store();
    const second = store();
    await first.update((clients) => identifyClient(clients, 'cursor', NOW));
    await second.update((clients) => identifyClient(clients, 'codex', NOW));

    await first.update((clients) => toggleGrant(clients, 'cursor', 'read'));

    expect((await second.read()).map((client) => client.key)).toStrictEqual([
      'cursor',
      'codex',
    ]);
  });

  it('runs updates of one process one after the other', async () => {
    const shared = store();

    await Promise.all(
      ['a', 'b', 'c'].map((name) =>
        shared.update((clients) => identifyClient(clients, name, NOW)),
      ),
    );

    expect(await shared.read()).toHaveLength(3);
  });

  it('loses no change when two processes update at the same time', async () => {
    // Two stores over one folder stand for the server and the TUI.
    const server = store();
    const screen = store();
    const names = Array.from(
      { length: 8 },
      (_, index) => `client-${String(index)}`,
    );

    await Promise.all(
      names.map((name, index) =>
        (index % 2 === 0 ? server : screen).update((clients) =>
          identifyClient(clients, name, NOW),
        ),
      ),
    );

    expect((await server.read()).map((client) => client.key).sort()).toEqual(
      names,
    );
    expect(existsSync(`${file}.lock`)).toBe(false);
  });

  it('takes over a lock its holder left behind', async () => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${file}.lock`, '');
    const longAgo = new Date(Date.now() - 60_000);
    utimesSync(`${file}.lock`, longAgo, longAgo);

    await store().update((clients) => identifyClient(clients, 'cursor', NOW));

    expect(await store().read()).toHaveLength(1);
  });

  it('gives up with a clear error while another process keeps the lock', async () => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${file}.lock`, 'someone-else');

    await expect(
      quickStore().update((clients) => identifyClient(clients, 'cursor', NOW)),
    ).rejects.toThrow(/locked by another browser-recorder process/u);
    expect(existsSync(file)).toBe(false);
    expect(readFileSync(`${file}.lock`, 'utf8')).toBe('someone-else');
  });

  it.skipIf(process.platform === 'win32')(
    'gives up instead of spinning on a stale lock it cannot remove',
    async () => {
      mkdirSync(folder, { recursive: true });
      writeFileSync(`${file}.lock`, 'dead');
      const longAgo = new Date(Date.now() - 60_000);
      utimesSync(`${file}.lock`, longAgo, longAgo);
      chmodSync(folder, 0o500);

      try {
        await expect(quickStore().update((clients) => clients)).rejects.toThrow(
          /locked/u,
        );
      } finally {
        chmodSync(folder, 0o700);
      }
    },
  );

  it('releases only a lock it still owns', async () => {
    await store().update((clients) => {
      // Another process took the lock over while this one held it.
      writeFileSync(`${file}.lock`, 'someone-else');
      return identifyClient(clients, 'cursor', NOW);
    });

    expect(readFileSync(`${file}.lock`, 'utf8')).toBe('someone-else');
  });

  it('reads a damaged file as no client and moves it aside before replacing it', async () => {
    await store().update((clients) => identifyClient(clients, 'cursor', NOW));
    writeFileSync(file, '{"version":1,"clients":[{"key"');

    await expect(store().read()).resolves.toStrictEqual([]);
    await store().update((clients) => identifyClient(clients, 'codex', NOW));

    expect((await store().read()).map((client) => client.key)).toStrictEqual([
      'codex',
    ]);
    const backups = readdirSync(folder).filter((name) =>
      name.startsWith('clients.json.damaged-'),
    );
    expect(backups).toHaveLength(1);
    expect(readFileSync(path.join(folder, backups[0] ?? ''), 'utf8')).toBe(
      '{"version":1,"clients":[{"key"',
    );
  });

  it('never rewrites a file a newer version wrote, and denies meanwhile', async () => {
    mkdirSync(folder, { recursive: true });
    const newer = '{"version":2,"clients":[{"key":"cursor"}]}';
    writeFileSync(file, newer);

    await expect(store().read()).resolves.toStrictEqual([]);
    await expect(
      store().update((clients) => identifyClient(clients, 'codex', NOW)),
    ).rejects.toThrow(/newer version of browser-recorder/u);
    expect(readFileSync(file, 'utf8')).toBe(newer);
  });

  it.skipIf(process.platform === 'win32')(
    'rejects when the file exists but cannot be read',
    async () => {
      await store().update((clients) => identifyClient(clients, 'cursor', NOW));
      chmodSync(file, 0o000);

      try {
        await expect(store().read()).rejects.toThrow();
        await expect(store().update((clients) => clients)).rejects.toThrow();
      } finally {
        chmodSync(file, 0o600);
      }
    },
  );
});
