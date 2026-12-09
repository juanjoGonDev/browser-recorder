import {
  chmodSync,
  existsSync,
  mkdirSync,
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

  it('reads a damaged file as no client and replaces it on the next update', async () => {
    await store().update((clients) => identifyClient(clients, 'cursor', NOW));
    writeFileSync(file, '{"version":1,"clients":[{"key"');

    await expect(store().read()).resolves.toStrictEqual([]);
    await store().update((clients) => identifyClient(clients, 'codex', NOW));
    expect((await store().read()).map((client) => client.key)).toStrictEqual([
      'codex',
    ]);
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
