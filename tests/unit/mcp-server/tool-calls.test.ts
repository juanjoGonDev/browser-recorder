import { describe, expect, it } from 'vitest';

import { createToolCalls } from '../../../src/mcp-server/application/tool-calls.ts';
import { ToolFailure } from '../../../src/mcp-server/application/tool-failure.ts';
import type { ToolHandlers } from '../../../src/mcp-server/application/tool-handlers.ts';
import type { ToolArguments } from '../../../src/mcp-server/domain/tool-arguments.ts';
import {
  allowedClient,
  memoryActivityLog,
  memoryClientStore,
} from '../../support/mcp-fakes.ts';

const NOW = new Date('2026-12-09T10:00:00.000Z');
const CLIENT = { key: 'claude-code', name: 'Claude-Code' };
const SIGNAL = new AbortController().signal;

function rig(
  handle: ToolHandlers['run'] = () =>
    Promise.resolve({
      structured: { recordings: [] },
      summary: '0 recordings',
    }),
) {
  const clients = memoryClientStore([allowedClient()]);
  const activity = memoryActivityLog();
  const seen: ToolArguments[] = [];
  const handlers: ToolHandlers = {
    run: (args, signal, caller) => {
      seen.push(args);
      return handle(args, signal, caller);
    },
  };
  const calls = createToolCalls({
    handlers,
    clients,
    activity,
    now: () => NOW,
  });
  return { calls, clients, activity, seen };
}

describe('src/mcp-server/application/tool-calls.ts', () => {
  it('runs a granted call and logs it without its arguments', async () => {
    const { calls, activity, seen } = rig();

    const outcome = await calls.call(
      CLIENT,
      { name: 'list_recordings', arguments: {} },
      SIGNAL,
    );

    expect(outcome).toStrictEqual({
      kind: 'result',
      result: {
        content: [{ type: 'text', text: '{"recordings":[]}' }],
        structuredContent: { recordings: [] },
        isError: false,
      },
    });
    expect(seen).toStrictEqual([{ tool: 'list_recordings' }]);
    expect(activity.entries).toStrictEqual([
      {
        at: NOW.toISOString(),
        client: 'Claude-Code',
        tool: 'list_recordings',
        outcome: 'ok',
        summary: '0 recordings',
      },
    ]);
  });

  it('answers an unknown or missing tool name with a protocol error', async () => {
    const { calls, activity } = rig();

    await expect(
      calls.call(CLIENT, { name: 'run_javascript' }, SIGNAL),
    ).resolves.toStrictEqual({
      kind: 'error',
      error: { code: -32602, message: 'Unknown tool "run_javascript".' },
    });
    await expect(calls.call(CLIENT, {}, SIGNAL)).resolves.toMatchObject({
      kind: 'error',
      error: { code: -32602 },
    });
    expect(activity.entries).toStrictEqual([]);
  });

  it('denies a pending client and tells it to ask for the grant', async () => {
    const { calls, clients, activity, seen } = rig();
    clients.clients = [{ ...allowedClient(), status: 'pending' }];

    const outcome = await calls.call(
      CLIENT,
      { name: 'replay_recording', arguments: { recording: 'secret search' } },
      SIGNAL,
    );

    expect(outcome).toMatchObject({
      kind: 'result',
      result: { isError: true },
    });
    expect(JSON.stringify(outcome)).toContain('open \\"MCP\\"');
    expect(seen).toStrictEqual([]);
    expect(activity.entries).toMatchObject([
      { tool: 'replay_recording', outcome: 'denied', summary: 'pending' },
    ]);
    expect(JSON.stringify(activity.entries)).not.toContain('secret search');
  });

  it('denies a permission the client does not hold, without running the tool', async () => {
    const { calls, clients, activity, seen } = rig();
    clients.clients = [
      allowedClient({ read: true, replay: false, edit: false }),
    ];

    const outcome = await calls.call(
      CLIENT,
      { name: 'replay_recording', arguments: { recording: 'a' } },
      SIGNAL,
    );

    expect(outcome).toMatchObject({ result: { isError: true } });
    expect(JSON.stringify(outcome)).toContain('\\"Replay\\" permission');
    expect(seen).toStrictEqual([]);
    expect(activity.entries).toMatchObject([
      { outcome: 'denied', summary: 'not granted' },
    ]);
  });

  it('reads the grants on every call, so a change applies at once', async () => {
    const { calls, clients } = rig();
    clients.clients = [{ ...allowedClient(), status: 'revoked' }];
    const call = () => calls.call(CLIENT, { name: 'list_recordings' }, SIGNAL);

    await expect(call()).resolves.toMatchObject({ result: { isError: true } });
    clients.clients = [allowedClient()];
    await expect(call()).resolves.toMatchObject({ result: { isError: false } });
  });

  it('denies everything when the grants cannot be read', async () => {
    const { calls, clients, seen } = rig();
    clients.failure = new Error('EACCES');

    const outcome = await calls.call(
      CLIENT,
      { name: 'list_recordings' },
      SIGNAL,
    );

    expect(outcome).toMatchObject({ result: { isError: true } });
    expect(seen).toStrictEqual([]);
  });

  it('turns invalid arguments into a tool error the model can fix', async () => {
    const { calls, activity } = rig();

    const outcome = await calls.call(
      CLIENT,
      { name: 'describe_recording', arguments: { recording: 3 } },
      SIGNAL,
    );

    expect(outcome).toMatchObject({ result: { isError: true } });
    expect(activity.entries).toMatchObject([
      { outcome: 'error', summary: 'invalid arguments' },
    ]);
  });

  it('shows a tool failure and logs its summary, not its message', async () => {
    const { calls, activity } = rig(() =>
      Promise.reject(
        new ToolFailure('No recording matches "x".', 'unknown recording'),
      ),
    );

    const outcome = await calls.call(
      CLIENT,
      { name: 'get_last_run', arguments: { recording: 'x' } },
      SIGNAL,
    );

    expect(outcome).toStrictEqual({
      kind: 'result',
      result: {
        content: [{ type: 'text', text: 'No recording matches "x".' }],
        isError: true,
      },
    });
    expect(activity.entries).toMatchObject([
      { outcome: 'error', summary: 'unknown recording' },
    ]);
  });

  it('hides the text of an unexpected failure, which may quote a file', async () => {
    const { calls, activity } = rig(() =>
      Promise.reject(new SyntaxError('Unexpected token in "hunter2"')),
    );

    const outcome = await calls.call(
      CLIENT,
      { name: 'list_recordings' },
      SIGNAL,
    );

    expect(JSON.stringify(outcome)).not.toContain('hunter2');
    expect(outcome).toMatchObject({ result: { isError: true } });
    expect(activity.entries).toMatchObject([
      { outcome: 'error', summary: 'internal error' },
    ]);
  });

  it('still answers when the activity log cannot be written', async () => {
    const { calls, activity } = rig();
    activity.failure = new Error('ENOSPC');

    await expect(
      calls.call(CLIENT, { name: 'list_recordings' }, SIGNAL),
    ).resolves.toMatchObject({ result: { isError: false } });
  });

  describe('the edit tools', () => {
    const editGrants = { read: true, replay: false, edit: true };
    const update = {
      name: 'update_recording',
      arguments: {
        recording: 'book-dentist',
        revision: 'r1',
        events: [],
        inputs: [],
        note: 'adapt',
      },
    };

    it('passes the name of the calling client to the handler', async () => {
      const callers: string[] = [];
      const { calls, clients } = rig((_args, _signal, caller) => {
        callers.push(caller);
        return Promise.resolve({
          structured: {},
          summary: 'book-dentist: undone',
        });
      });
      clients.clients = [allowedClient(editGrants)];

      await calls.call(
        CLIENT,
        { name: 'undo_last_change', arguments: { recording: 'book-dentist' } },
        SIGNAL,
      );

      expect(callers).toStrictEqual(['Claude-Code']);
    });

    it('denies an edit to a client without the Edit permission and logs no content', async () => {
      const { calls, activity, seen } = rig();

      const outcome = await calls.call(CLIENT, update, SIGNAL);

      expect(outcome).toMatchObject({ result: { isError: true } });
      expect(seen).toStrictEqual([]);
      expect(activity.entries).toMatchObject([
        { tool: 'update_recording', outcome: 'denied' },
      ]);
    });

    it('answers a refused edit as a tool error carrying its details, logged as a summary only', async () => {
      const { calls, clients, activity } = rig(() =>
        Promise.reject(
          new ToolFailure('stale', 'book-dentist: stale', {
            isStale: true,
            revision: 'r9',
          }),
        ),
      );
      clients.clients = [allowedClient(editGrants)];

      const outcome = await calls.call(CLIENT, update, SIGNAL);

      expect(outcome).toStrictEqual({
        kind: 'result',
        result: {
          content: [
            {
              type: 'text',
              text: '{"message":"stale","isStale":true,"revision":"r9"}',
            },
          ],
          structuredContent: {
            message: 'stale',
            isStale: true,
            revision: 'r9',
          },
          isError: true,
        },
      });
      expect(activity.entries).toMatchObject([
        {
          tool: 'update_recording',
          outcome: 'error',
          summary: 'book-dentist: stale',
        },
      ]);
      expect(JSON.stringify(activity.entries)).not.toContain('adapt');
    });
  });
});
