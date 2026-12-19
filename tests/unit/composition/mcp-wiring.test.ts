import { readFileSync } from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { describe, expect, it, vi } from 'vitest';

import {
  createMcpAppServices,
  runMcpServer,
} from '../../../src/composition/mcp-wiring.ts';
import type { RecorderTools } from '../../../src/mcp-server/application/ports/recorder-tools.ts';
import { NO_EDITS, unusedEditor } from '../../support/edit-fakes.ts';
import { createScratchDir } from '../../support/scratch-root.ts';

const NOW = new Date('2026-12-09T10:00:00.000Z');
const CONNECT = {
  platform: 'linux',
  nodePath: '/usr/bin/node',
  entryPath: '/app/dist/main.js',
};

const TOOLS: RecorderTools = {
  listRecordings: () => Promise.resolve([]),
  findRecording: () => Promise.resolve({ kind: 'not-found' }),
  describeRecording: () => Promise.reject(new Error('unused')),
  viewRecording: () => Promise.reject(new Error('unused')),
  replay: () => Promise.reject(new Error('unused')),
  inspectPage: () => Promise.reject(new Error('unused')),
  lastRun: () => Promise.resolve(null),
  cloneRecording: () => Promise.reject(new Error('unused')),
  startManagedReplay: () => Promise.reject(new Error('unused')),
  getManagedReplayStatus: () => Promise.reject(new Error('unused')),
  continueManagedReplay: () => Promise.reject(new Error('unused')),
  cancelManagedReplay: () => Promise.reject(new Error('unused')),
  dispose: () => Promise.resolve(),
};

function rpc(id: number, method: string, params: object): string {
  return `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`;
}

async function serve(appDataRoot: string, input: string): Promise<string[]> {
  const stdin = new PassThrough();
  const stdout = new PassThrough();
  const chunks: string[] = [];
  stdout.on('data', (chunk: Buffer) => chunks.push(chunk.toString('utf8')));
  const exit = runMcpServer({
    appDataRoot,
    serverVersion: '0.3.0',
    tools: TOOLS,
    editor: unusedEditor,
    input: stdin,
    output: stdout,
    signals: { listen: () => () => undefined },
    now: () => NOW,
  });
  stdin.end(input);
  await expect(exit).resolves.toBe(0);
  return chunks
    .join('')
    .split('\n')
    .filter((line) => line !== '');
}

const HANDSHAKE = rpc(0, 'initialize', {
  protocolVersion: '2025-06-18',
  capabilities: {},
  clientInfo: { name: 'Claude-Code', version: '1' },
});
const LIST = rpc(1, 'tools/call', { name: 'list_recordings', arguments: {} });

describe('src/composition/mcp-wiring.ts', () => {
  it.each(['SIGINT', 'SIGTERM'] as const)(
    'stops serving on %s, answers what it read and stops listening',
    async (signal) => {
      const root = createScratchDir('mcp-wiring-');
      const stdin = new PassThrough();
      const stdout = new PassThrough();
      const chunks: string[] = [];
      stdout.on('data', (chunk: Buffer) => chunks.push(chunk.toString('utf8')));
      let interrupt: (name: typeof signal) => void = () => undefined;
      let isListening = false;
      const dispose = vi.fn(() => Promise.resolve());

      const exit = runMcpServer({
        appDataRoot: root,
        serverVersion: '0.3.0',
        tools: { ...TOOLS, dispose },
        editor: unusedEditor,
        input: stdin,
        output: stdout,
        signals: {
          listen: (handler) => {
            interrupt = handler;
            isListening = true;
            return () => {
              isListening = false;
            };
          },
        },
        now: () => NOW,
      });
      stdin.write(HANDSHAKE);
      await vi.waitFor(() => {
        expect(chunks.join('')).toContain('"id":0');
      });
      interrupt(signal);

      await expect(exit).resolves.toBe(0);
      expect(isListening).toBe(false);
      expect(stdin.writableEnded).toBe(false);
      expect(dispose).toHaveBeenCalledOnce();
    },
  );

  it('serves stdio until the input ends, denying a client nobody approved', async () => {
    const root = createScratchDir('mcp-wiring-');

    const lines = await serve(root, HANDSHAKE + LIST);

    const replies = lines.map((line) => JSON.parse(line) as { id: number });
    expect(replies.map((reply) => reply.id).sort()).toEqual([0, 1]);
    expect(lines.join('\n')).toContain('\\"MCP\\"');
    const activity = readFileSync(
      path.join(root, 'mcp', 'activity.jsonl'),
      'utf8',
    );
    expect(activity).toContain('"outcome":"denied"');
  });

  it('lets the TUI grant a client that connected, which the next call sees', async () => {
    const root = createScratchDir('mcp-wiring-');
    await serve(root, HANDSHAKE);
    const services = createMcpAppServices({
      appDataRoot: root,
      connect: CONNECT,
      edits: NO_EDITS,
    });

    await services.toggleGrant('claude-code', 'read');
    const lines = await serve(root, HANDSHAKE + LIST);

    expect(lines.join('\n')).toContain('"isError":false');
    const view = await services.load();
    expect(view.clients).toMatchObject([
      {
        key: 'claude-code',
        name: 'Claude-Code',
        status: 'allowed',
        grants: { read: true, replay: false, edit: false },
      },
    ]);
    expect(view.activity.map((entry) => entry.outcome)).toEqual(['ok']);
    expect(view.connect.claudeCode).toContain("'/app/dist/main.js' mcp");
  });

  it('revokes and forgets a client from the TUI', async () => {
    const root = createScratchDir('mcp-wiring-');
    await serve(root, HANDSHAKE);
    const services = createMcpAppServices({
      appDataRoot: root,
      connect: CONNECT,
      edits: NO_EDITS,
    });

    await services.revoke('claude-code');
    expect((await services.load()).clients[0]?.status).toBe('revoked');
    await services.forget('claude-code');

    expect((await services.load()).clients).toEqual([]);
  });

  it('lists the changes, newest 200, and restores one through the edits service', async () => {
    const root = createScratchDir('mcp-wiring-');
    const change = {
      slug: 'booking',
      file: 'a.json',
      at: '2026-12-09T10:00:00.000Z',
      client: 'Claude-Code',
      tool: 'update' as const,
      changed: 1,
      note: 'adapt',
      diff: ['~ step 1'],
    };
    const changes = vi.fn(() => Promise.resolve([change]));
    const restore = vi.fn(() => Promise.resolve({ revision: 'r2' }));
    const services = createMcpAppServices({
      appDataRoot: root,
      connect: CONNECT,
      edits: { changes, restore },
    });

    await expect(services.changes()).resolves.toStrictEqual([change]);
    await services.restore('booking', 'a.json');

    expect(changes).toHaveBeenCalledWith(200);
    expect(restore).toHaveBeenCalledWith('booking', 'a.json');
  });
});
