import net from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';

import type { AiaServer } from '../../support/aia-server.ts';
import { startAiaServer } from '../../support/aia-server.ts';

// What another checkout running the same e2e file looks like: a process that
// holds the port and lets it go a moment later.
const RELEASE_AFTER_MS = 200;
const WAIT_MS = 3000;
const SHORT_WAIT_MS = 300;

function holdPort(): Promise<{ port: number; release: () => Promise<void> }> {
  const holder = net.createServer();
  return new Promise((resolve) => {
    holder.listen(0, '127.0.0.1', () => {
      const address = holder.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      resolve({
        port,
        release: () =>
          new Promise<void>((done) => {
            holder.close(() => {
              done();
            });
          }),
      });
    });
  });
}

describe('tests/support/aia-server.ts', () => {
  const started: AiaServer[] = [];
  afterEach(async () => {
    await Promise.all(started.splice(0).map((server) => server.close()));
  });

  it('waits while another run holds the port, then serves the intermediate', async () => {
    const { port, release } = await holdPort();
    setTimeout(() => void release(), RELEASE_AFTER_MS);

    const server = await startAiaServer({ port, waitMs: WAIT_MS });
    started.push(server);
    const response = await fetch(
      `http://127.0.0.1:${String(port)}/intermediate.cer`,
    );

    expect(response.status).toBe(200);
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0);
  });

  it('fails with a message that names the held port and the cause', async () => {
    const { port, release } = await holdPort();

    try {
      await expect(
        startAiaServer({ port, waitMs: SHORT_WAIT_MS }),
      ).rejects.toThrow(
        new RegExp(`port ${String(port)} is held by another process`, 'u'),
      );
    } finally {
      await release();
    }
  });
});
