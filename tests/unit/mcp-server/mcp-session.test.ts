import { describe, expect, it } from 'vitest';

import { createMcpSession } from '../../../src/mcp-server/application/mcp-session.ts';
import type {
  CallOutcome,
  SessionClient,
  ToolCalls,
} from '../../../src/mcp-server/application/tool-calls.ts';
import { toolSuccess } from '../../../src/mcp-server/domain/mcp-protocol.ts';
import { memoryClientStore } from '../../support/mcp-fakes.ts';

const NOW = new Date('2026-12-09T10:00:00.000Z');

interface Call {
  readonly client: SessionClient;
  readonly params: unknown;
  readonly signal: AbortSignal;
  finish(outcome: CallOutcome): void;
}

function rig() {
  const clients = memoryClientStore();
  const calls: Call[] = [];
  const tools: ToolCalls = {
    call: (client, params, signal) =>
      new Promise((resolve) => {
        calls.push({ client, params, signal, finish: resolve });
      }),
  };
  const session = createMcpSession({
    serverVersion: '0.4.0',
    clients,
    tools,
    now: () => NOW,
  });
  const send = async (message: object): Promise<unknown> => {
    const reply = await session.handle(
      JSON.stringify({ jsonrpc: '2.0', ...message }),
    );
    return reply === null ? null : JSON.parse(reply);
  };
  const initialize = (version = '2025-06-18') =>
    send({
      id: 0,
      method: 'initialize',
      params: {
        protocolVersion: version,
        capabilities: {},
        clientInfo: { name: 'Claude-Code', version: '2.1' },
      },
    });
  return { session, clients, calls, send, initialize };
}

async function settle(): Promise<void> {
  await new Promise((resolve) => {
    setImmediate(resolve);
  });
}

describe('src/mcp-server/application/mcp-session.ts', () => {
  it('answers initialize with the negotiated version and the tools capability', async () => {
    const { initialize } = rig();

    const reply = await initialize();

    expect(reply).toMatchObject({
      id: 0,
      result: {
        protocolVersion: '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'browser-recorder', version: '0.4.0' },
      },
    });
    expect(JSON.stringify(reply)).toContain('MCP');
  });

  it('points to the editing guide and says what each level of access shows', async () => {
    const { initialize } = rig();

    const reply = (await initialize()) as {
      result: { instructions: string };
    };

    const { instructions } = reply.result;
    expect(instructions).toContain('get_editing_guide');
    expect(instructions).toContain('Edit permission');
    expect(instructions).toContain('never contain typed values');
    expect(instructions).toContain('never passwords, sensitive inputs');
  });

  it('offers its latest version to a client asking for an unknown one', async () => {
    const { initialize } = rig();

    await expect(initialize('1999-01-01')).resolves.toMatchObject({
      result: { protocolVersion: '2025-11-25' },
    });
  });

  it('stores a client it never saw as pending', async () => {
    const { initialize, clients } = rig();

    await initialize();

    expect(clients.clients).toMatchObject([
      { key: 'claude-code', status: 'pending', lastSeenAt: NOW.toISOString() },
    ]);
  });

  it('still answers initialize when the grants cannot be stored', async () => {
    const { initialize, clients } = rig();
    clients.failure = new Error('EACCES');

    await expect(initialize()).resolves.toMatchObject({
      result: { protocolVersion: '2025-06-18' },
    });
  });

  it('answers ping at any time', async () => {
    const { send } = rig();

    await expect(send({ id: 'p', method: 'ping' })).resolves.toStrictEqual({
      jsonrpc: '2.0',
      id: 'p',
      result: {},
    });
  });

  it('refuses requests before initialize and a second initialize', async () => {
    const { send, initialize } = rig();

    await expect(send({ id: 1, method: 'tools/list' })).resolves.toMatchObject({
      id: 1,
      error: { code: -32600 },
    });
    await initialize();
    await expect(initialize()).resolves.toMatchObject({
      error: { code: -32600 },
    });
  });

  it('lists the tools once initialized', async () => {
    const { send, initialize } = rig();
    await initialize();

    const reply = (await send({ id: 2, method: 'tools/list' })) as {
      result: { tools: { name: string }[] };
    };

    expect(reply.result.tools.map((tool) => tool.name)).toStrictEqual([
      'list_recordings',
      'describe_recording',
      'replay_recording',
      'get_last_run',
      'get_recording',
      'inspect_page',
      'get_editing_guide',
      'validate_recording',
      'update_recording',
      'undo_last_change',
      'clone_recording',
      'start_managed_replay',
      'get_managed_replay_status',
      'continue_managed_replay',
      'cancel_managed_replay',
    ]);
  });

  it('runs a tool call for the client that initialized', async () => {
    const { send, initialize, calls } = rig();
    await initialize();
    const params = { name: 'list_recordings', arguments: {} };

    const pending = send({ id: 3, method: 'tools/call', params });
    await settle();
    calls[0]?.finish({
      kind: 'result',
      result: toolSuccess({ recordings: [] }),
    });

    await expect(pending).resolves.toMatchObject({
      id: 3,
      result: { structuredContent: { recordings: [] }, isError: false },
    });
    expect(calls[0]?.client).toStrictEqual({
      key: 'claude-code',
      name: 'Claude-Code',
    });
    expect(calls[0]?.params).toStrictEqual(params);
  });

  it('answers a call refused by the protocol with its error', async () => {
    const { send, initialize, calls } = rig();
    await initialize();

    const pending = send({ id: 4, method: 'tools/call', params: {} });
    await settle();
    calls[0]?.finish({
      kind: 'error',
      error: { code: -32602, message: 'Unknown tool "x".' },
    });

    await expect(pending).resolves.toMatchObject({
      id: 4,
      error: { code: -32602, message: 'Unknown tool "x".' },
    });
  });

  it('aborts a cancelled call and drops its answer', async () => {
    const { send, initialize, calls } = rig();
    await initialize();
    const pending = send({
      id: 5,
      method: 'tools/call',
      params: { name: 'replay_recording' },
    });
    await settle();

    await expect(
      send({ method: 'notifications/cancelled', params: { requestId: 5 } }),
    ).resolves.toBeNull();
    expect(calls[0]?.signal.aborted).toBe(true);
    calls[0]?.finish({ kind: 'result', result: toolSuccess({}) });
    await expect(pending).resolves.toBeNull();
  });

  it('aborts every running call when closed and still answers it', async () => {
    const { send, initialize, calls, session } = rig();
    await initialize();
    const pending = send({ id: 6, method: 'tools/call', params: {} });
    await settle();

    session.close();

    expect(calls[0]?.signal.aborted).toBe(true);
    calls[0]?.finish({ kind: 'result', result: toolSuccess({}) });
    await expect(pending).resolves.toMatchObject({ id: 6 });
  });

  it('refuses a request whose id is still running, so cancel and close keep reaching the first', async () => {
    const { send, initialize, calls, session } = rig();
    await initialize();
    const first = send({ id: 7, method: 'tools/call', params: {} });
    await settle();

    const reused = await send({ id: 7, method: 'tools/call', params: {} });

    expect(reused).toMatchObject({ id: 7, error: { code: -32600 } });
    expect(calls).toHaveLength(1);
    await send({ method: 'notifications/cancelled', params: { requestId: 7 } });
    expect(calls[0]?.signal.aborted).toBe(true);
    calls[0]?.finish({ kind: 'result', result: toolSuccess({}) });
    await expect(first).resolves.toBeNull();
    const again = send({ id: 7, method: 'tools/call', params: {} });
    await settle();
    session.close();
    expect(calls[1]?.signal.aborted).toBe(true);
    calls[1]?.finish({ kind: 'result', result: toolSuccess({}) });
    await expect(again).resolves.toMatchObject({ id: 7, result: {} });
  });

  it('answers an unknown method and ignores unknown notifications', async () => {
    const { send, initialize } = rig();
    await initialize();

    await expect(
      send({ id: 7, method: 'resources/list' }),
    ).resolves.toMatchObject({ error: { code: -32601 } });
    await expect(
      send({ method: 'notifications/initialized' }),
    ).resolves.toBeNull();
    await expect(send({ method: 'notifications/other' })).resolves.toBeNull();
  });

  it('answers a line it cannot parse and ignores a blank one', async () => {
    const { session } = rig();

    const reply = await session.handle('{oops');

    expect(JSON.parse(reply ?? '')).toMatchObject({
      id: null,
      error: { code: -32700 },
    });
    await expect(session.handle('')).resolves.toBeNull();
  });
});
