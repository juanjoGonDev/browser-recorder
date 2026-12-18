import { spawn } from 'node:child_process';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { appDataRootFor } from '../../src/browser-profiles/domain/profile-layout.ts';
import { createMcpAppServices } from '../../src/composition/mcp-wiring.ts';
import {
  BUILD_TIMEOUT_MS,
  createTempPackageRoot,
  type TempPackageRoot,
} from '../support/cli-package-root.ts';
import { recordingOf } from '../support/golden-recordings.ts';
import { createScratchDir } from '../support/scratch-root.ts';

const SECRET = 'p@ss-€-secret';
const QUERY_TOKEN = 'tok-5e4d3c2b1a';
const CLIENT = 'E2E Client';

interface Reply {
  readonly jsonrpc: string;
  readonly id: number;
  readonly result?: {
    readonly isError?: boolean;
    readonly structuredContent?: unknown;
    readonly content?: readonly { readonly text: string }[];
  };
}

interface Session {
  readonly code: number | null;
  readonly lines: readonly string[];
  readonly replies: readonly Reply[];
}

function rpc(id: number, method: string, params: object): string {
  return `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`;
}

const HANDSHAKE = [
  rpc(0, 'initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: CLIENT, version: '1.0.0' },
  }),
  `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`,
].join('');

function call(id: number, name: string, args: object = {}): string {
  return rpc(id, 'tools/call', { name, arguments: args });
}

describe('node dist/main.js mcp (temporary package root, isolated home)', () => {
  let pkg: TempPackageRoot;
  let home: string;
  let env: Record<string, string>;

  beforeAll(async () => {
    pkg = await createTempPackageRoot();
    pkg.writeRecording(
      recordingOf(
        [
          {
            kind: 'goto',
            offsetMs: 0,
            pageId: 'page1',
            url: `https://example.com/inbox?token=${QUERY_TOKEN}`,
          },
          {
            kind: 'fill',
            offsetMs: 100,
            pageId: 'page1',
            target: {
              locator: { kind: 'label', text: 'Password' },
              nth: null,
              framePath: [],
              description: 'Password',
            },
            value: SECRET,
            isSensitive: true,
          },
        ],
        {
          name: 'Sign in',
          slug: 'sign-in',
          startUrl: `https://example.com/login?token=${QUERY_TOKEN}`,
        },
      ),
    );
    home = createScratchDir('mcp-home-');
    env = {
      HOME: home,
      USERPROFILE: home,
      LOCALAPPDATA: path.join(home, 'AppData', 'Local'),
      XDG_DATA_HOME: path.join(home, 'data'),
    };
  }, BUILD_TIMEOUT_MS);

  afterAll(() => {
    pkg.dispose();
  });

  /** One connection: every line is sent, then stdin ends. */
  async function session(input: string): Promise<Session> {
    const child = spawn(
      process.execPath,
      [path.join(pkg.root, 'dist', 'main.js'), 'mcp'],
      {
        cwd: pkg.root,
        env: { ...process.env, BROWSER_RECORDER_HEADLESS: '1', ...env },
        stdio: ['pipe', 'pipe', 'pipe'],
      },
    );
    let stdout = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString('utf8');
    });
    child.stdin.end(input);
    const code = await new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('close', resolve);
    });
    const lines = stdout.split('\n').filter((line) => line !== '');
    const replies = lines.map((line) => JSON.parse(line) as Reply);
    return { code, lines, replies: replies.sort((a, b) => a.id - b.id) };
  }

  function appDataRoot(): string {
    return appDataRootFor(process.platform, env, home);
  }

  it('denies a client nobody approved and keeps stdout to protocol messages', async () => {
    const { code, replies } = await session(
      HANDSHAKE + rpc(1, 'tools/list', {}) + call(2, 'list_recordings'),
    );

    expect(code).toBe(0);
    expect(replies.map((reply) => [reply.jsonrpc, reply.id])).toEqual([
      ['2.0', 0],
      ['2.0', 1],
      ['2.0', 2],
    ]);
    expect(replies[2]?.result?.isError).toBe(true);
    expect(replies[2]?.result?.content?.[0]?.text).toContain('"MCP"');
  });

  it('serves a granted client without revealing typed values or queries', async () => {
    await session(HANDSHAKE);
    const screen = createMcpAppServices({
      appDataRoot: appDataRoot(),
      connect: { platform: process.platform, nodePath: 'node', entryPath: 'x' },
    });
    await screen.toggleGrant(CLIENT.toLowerCase(), 'read');

    const { code, lines, replies } = await session(
      HANDSHAKE +
        call(1, 'list_recordings') +
        call(2, 'describe_recording', { recording: 'Sign in' }) +
        call(3, 'replay_recording', { recording: 'sign-in' }),
    );

    expect(code).toBe(0);
    expect(replies[1]?.result?.structuredContent).toMatchObject({
      recordings: [{ slug: 'sign-in', name: 'Sign in' }],
    });
    expect(replies[2]?.result?.isError).toBe(false);
    expect(replies[3]?.result?.content?.[0]?.text).toContain('"Replay"');
    expect(lines.join('\n')).not.toContain(SECRET);
    expect(lines.join('\n')).not.toContain(QUERY_TOKEN);
    const view = await screen.load();
    // Calls run side by side, so they are logged as they finish.
    expect(view.activity.map((entry) => entry.outcome).sort()).toEqual([
      'denied',
      'denied',
      'ok',
      'ok',
    ]);
  });
});
