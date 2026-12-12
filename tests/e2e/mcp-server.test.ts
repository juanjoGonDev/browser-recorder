import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
import type { FixtureServer } from '../support/fixture-server.ts';
import { startFixtureServer } from '../support/fixture-server.ts';
import { createScratchDir } from '../support/scratch-root.ts';
import { NO_EDITS } from '../support/edit-fakes.ts';

const SECRET = 'p@ss-€-secret';
const QUERY_TOKEN = 'tok-5e4d3c2b1a';
const REPLY_TIMEOUT_MS = 60_000;
const POLL_MS = 50;
const CLIENT = 'E2E Client';
const PIN = '4321-never-shown';
const NOTES = {
  locator: { kind: 'label', text: 'Notes' },
  nth: null,
  framePath: [],
  description: 'Notes',
} as const;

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

function resultOf(
  replies: readonly Reply[],
  id: number,
): NonNullable<Reply['result']> {
  const result = replies.find((reply) => reply.id === id)?.result;
  if (result === undefined)
    throw new Error(`No result for request ${String(id)}.`);
  return result;
}

function textOf(replies: readonly Reply[], id: number): string {
  return resultOf(replies, id).content?.[0]?.text ?? '';
}

/** Requests that get a reply: those with an id. */
function expectedReplies(input: string): number {
  return input
    .split('\n')
    .filter((line) => line !== '')
    .filter((line) => 'id' in (JSON.parse(line) as object)).length;
}

/** Closing stdin cancels a call that still runs, so the replies come first. */
async function waitForReplies(
  read: () => string,
  count: number,
): Promise<void> {
  const deadline = Date.now() + REPLY_TIMEOUT_MS;
  while (
    read()
      .split('\n')
      .filter((line) => line.includes('"jsonrpc"')).length < count
  ) {
    if (Date.now() > deadline) throw new Error('The server did not reply.');
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

function call(id: number, name: string, args: object = {}): string {
  return rpc(id, 'tools/call', { name, arguments: args });
}

describe('node dist/main.js mcp (temporary package root, isolated home)', () => {
  let pkg: TempPackageRoot;
  let home: string;
  let env: Record<string, string>;
  let server: FixtureServer;

  beforeAll(async () => {
    server = await startFixtureServer();
    pkg = await createTempPackageRoot();
    pkg.writeRecording(
      recordingOf(
        [
          {
            kind: 'goto',
            offsetMs: 0,
            pageId: 'page1',
            url: server.urlFor('typing.html'),
          },
          {
            kind: 'fill',
            offsetMs: 100,
            pageId: 'page1',
            target: NOTES,
            value: { kind: 'template', text: '{people}:{pin}' },
            isSensitive: true,
          },
          {
            kind: 'click',
            offsetMs: 200,
            pageId: 'page1',
            target: {
              locator: { kind: 'role', role: 'button', name: 'Send' },
              nth: null,
              framePath: [],
              description: 'Send button',
            },
            button: 'left',
            modifiers: [],
          },
        ],
        {
          name: 'Booking',
          slug: 'booking',
          schemaVersion: 3,
          inputs: [
            { name: 'people', type: 'number', isRequired: true },
            {
              name: 'pin',
              type: 'string',
              isRequired: true,
              isSensitive: true,
            },
          ],
        },
      ),
    );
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

  afterAll(async () => {
    pkg.dispose();
    await server.close();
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
    child.stdin.write(input);
    await waitForReplies(() => stdout, expectedReplies(input));
    child.stdin.end();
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
      edits: NO_EDITS,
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
      recordings: expect.arrayContaining([
        expect.objectContaining({ slug: 'sign-in', name: 'Sign in' }),
      ]) as unknown,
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

  async function grant(...permissions: ('read' | 'replay' | 'edit')[]) {
    const screen = createMcpAppServices({
      appDataRoot: appDataRoot(),
      connect: { platform: process.platform, nodePath: 'node', entryPath: 'x' },
      edits: NO_EDITS,
    });
    const { clients } = await screen
      .load()
      .then((view) => ({ clients: view.clients }));
    const known = clients.find((client) => client.key === CLIENT.toLowerCase());
    for (const permission of ['read', 'replay', 'edit'] as const) {
      const isOn = known?.grants[permission] === true;
      if (isOn !== permissions.includes(permission)) {
        await screen.toggleGrant(CLIENT.toLowerCase(), permission);
      }
    }
  }

  it('lists the inspection tools and denies get_recording without the Edit grant', async () => {
    await grant('read', 'replay');

    const { replies } = await session(
      HANDSHAKE +
        rpc(1, 'tools/list', {}) +
        call(2, 'get_recording', { recording: 'booking' }) +
        call(3, 'get_editing_guide') +
        call(4, 'inspect_page', { recording: 'booking', stopBefore: 1 }),
    );

    const listed = (
      resultOf(replies, 1) as unknown as { tools: { name: string }[] }
    ).tools.map((tool) => tool.name);
    expect(listed).toEqual(
      expect.arrayContaining([
        'get_recording',
        'inspect_page',
        'get_editing_guide',
      ]),
    );
    expect(resultOf(replies, 2).isError).toBe(true);
    expect(textOf(replies, 2)).toContain('"Edit"');
    expect(resultOf(replies, 3).isError).toBe(false);
    expect(resultOf(replies, 4).isError).toBe(true);
    expect(textOf(replies, 4)).toContain('"Edit"');
  });

  it('describes a recording, then replays it with inputs without revealing the sensitive one', async () => {
    await grant('read', 'replay', 'edit');

    const { lines, replies } = await session(
      HANDSHAKE +
        call(1, 'describe_recording', { recording: 'booking' }) +
        call(2, 'replay_recording', {
          recording: 'booking',
          headless: true,
          inputs: { people: 2, pin: PIN },
        }) +
        call(3, 'get_recording', { recording: 'booking' }),
    );

    expect(resultOf(replies, 1).structuredContent).toMatchObject({
      inputs: [{ name: 'people' }, { name: 'pin', isSensitive: true }],
      stepCount: 3,
    });
    expect(resultOf(replies, 2).isError).toBe(false);
    expect(resultOf(replies, 2).structuredContent).toMatchObject({
      status: 'succeeded',
      inputs: { people: 2 },
    });
    const view = resultOf(replies, 3).structuredContent as {
      slug: string;
      revision: string;
    };
    expect(view.slug).toBe('booking');
    expect(view.revision).toMatch(/^[0-9a-f]{16}$/u);
    expect(lines.join('\n')).not.toContain(PIN);
  });

  it('inspects the page before a step, headless, leaving the last run alone', async () => {
    await grant('read', 'replay', 'edit');
    const lastRun = async (): Promise<unknown> => {
      const { replies } = await session(
        HANDSHAKE + call(1, 'get_last_run', { recording: 'booking' }),
      );
      return resultOf(replies, 1).structuredContent;
    };
    const before = await lastRun();

    const { lines, replies } = await session(
      HANDSHAKE +
        call(1, 'inspect_page', {
          recording: 'booking',
          stopBefore: 2,
          inputs: { people: 3, pin: PIN },
        }),
    );

    expect(resultOf(replies, 1).isError).toBe(false);
    expect(resultOf(replies, 1).structuredContent).toMatchObject({
      isReached: true,
      step: 2,
    });
    expect(lines.join('\n')).not.toContain(PIN);
    expect(before).toMatchObject({ run: { status: 'succeeded' } });
    await expect(lastRun()).resolves.toStrictEqual(before);
  });

  interface RecordingView {
    readonly revision: string;
    readonly events: { readonly offsetMs: number }[];
    readonly inputs: readonly unknown[];
  }

  async function viewOf(slug: string): Promise<RecordingView> {
    const { replies } = await session(
      HANDSHAKE + call(1, 'get_recording', { recording: slug }),
    );
    return resultOf(replies, 1).structuredContent as RecordingView;
  }

  /** The recording as the client sees it, with one step moved in time. */
  function retimed(view: RecordingView, index: number, offsetMs: number) {
    const events = view.events.map((step, at) =>
      at === index ? { ...step, offsetMs } : step,
    );
    return { revision: view.revision, events, inputs: view.inputs };
  }

  it('adapts a recording: validates, updates, replays it, refuses a stale update and undoes', async () => {
    await grant('read', 'replay', 'edit');
    const view = await viewOf('booking');
    const edit = retimed(view, 2, 250);

    const validated = await session(
      HANDSHAKE +
        call(1, 'validate_recording', { recording: 'booking', ...edit }),
    );
    const { lines, replies } = await session(
      HANDSHAKE +
        call(1, 'update_recording', {
          recording: 'booking',
          ...edit,
          note: 'slow the click',
        }),
    );

    expect(resultOf(validated.replies, 1).structuredContent).toMatchObject({
      isValid: true,
      problems: [],
    });
    expect(resultOf(replies, 1).isError).toBe(false);
    const updated = resultOf(replies, 1).structuredContent as {
      revision: string;
    };
    expect(updated.revision).not.toBe(view.revision);

    const replayed = await session(
      HANDSHAKE +
        call(1, 'replay_recording', {
          recording: 'booking',
          headless: true,
          inputs: { people: 2, pin: PIN },
        }),
    );
    // Calls of one connection run side by side: a stale update and an undo
    // each need a session of their own to be told apart.
    const refused = await session(
      HANDSHAKE +
        call(1, 'update_recording', { recording: 'booking', ...edit }),
    );
    const undone = await session(
      HANDSHAKE + call(1, 'undo_last_change', { recording: 'booking' }),
    );

    expect(resultOf(replayed.replies, 1).structuredContent).toMatchObject({
      status: 'succeeded',
    });
    expect(resultOf(refused.replies, 1).isError).toBe(true);
    expect(resultOf(refused.replies, 1).structuredContent).toMatchObject({
      isStale: true,
      revision: updated.revision,
    });
    expect(resultOf(undone.replies, 1).isError).toBe(false);
    const restored = await viewOf('booking');
    expect(restored.events[2]?.offsetMs).toBe(200);
    const sent = [
      validated.lines,
      lines,
      replayed.lines,
      refused.lines,
      undone.lines,
    ];
    expect(sent.flat().join('\n')).not.toContain(PIN);
  });

  it('keeps a masked password and query on disk through an update, never sending them', async () => {
    await grant('read', 'replay', 'edit');
    const view = await viewOf('sign-in');
    const edit = retimed(view, 1, 150);

    const { lines, replies } = await session(
      HANDSHAKE +
        call(1, 'update_recording', { recording: 'sign-in', ...edit }),
    );

    expect(resultOf(replies, 1).isError).toBe(false);
    const saved = readFileSync(
      path.join(pkg.root, 'recordings', 'sign-in', 'recording.json'),
      'utf8',
    );
    expect(saved).toContain(SECRET);
    expect(saved).toContain(QUERY_TOKEN);
    expect(lines.join('\n')).not.toContain(SECRET);
    expect(lines.join('\n')).not.toContain(QUERY_TOKEN);
    const again = await viewOf('sign-in');
    expect(again.events[1]?.offsetMs).toBe(150);
  });
});
