import { describe, expect, it } from 'vitest';

import {
  LATEST_PROTOCOL_VERSION,
  MAX_LINE_LENGTH,
  RPC_ERRORS,
  initializeResult,
  negotiateVersion,
  parseMessage,
  readClientInfo,
  serializeError,
  serializeResult,
  toolFailure,
  toolSuccess,
} from '../../../src/mcp-server/domain/mcp-protocol.ts';

describe('src/mcp-server/domain/mcp-protocol.ts', () => {
  describe('parseMessage', () => {
    it('reads a request with its id, method and params', () => {
      const line = JSON.stringify({
        jsonrpc: '2.0',
        id: 7,
        method: 'tools/list',
        params: { cursor: 'a' },
      });

      expect(parseMessage(line)).toStrictEqual({
        kind: 'request',
        id: 7,
        method: 'tools/list',
        params: { cursor: 'a' },
      });
    });

    it('keeps a string id and reads a missing params as undefined', () => {
      const line = '{"jsonrpc":"2.0","id":"x-1","method":"ping"}';

      expect(parseMessage(line)).toStrictEqual({
        kind: 'request',
        id: 'x-1',
        method: 'ping',
        params: undefined,
      });
    });

    it('reads a message without an id as a notification', () => {
      const line =
        '{"jsonrpc":"2.0","method":"notifications/cancelled","params":{"requestId":3}}';

      expect(parseMessage(line)).toStrictEqual({
        kind: 'notification',
        method: 'notifications/cancelled',
        params: { requestId: 3 },
      });
    });

    it('answers text that is not JSON with a parse error and no id', () => {
      expect(parseMessage('{not json')).toStrictEqual({
        kind: 'invalid',
        id: null,
        error: { code: RPC_ERRORS.parse, message: 'Parse error.' },
      });
    });

    it('refuses a line longer than the limit before parsing it', () => {
      const line = `"${'a'.repeat(MAX_LINE_LENGTH)}"`;

      expect(parseMessage(line)).toMatchObject({
        kind: 'invalid',
        id: null,
        error: { code: RPC_ERRORS.parse },
      });
    });

    it('refuses a batch as an invalid request', () => {
      const line = '[{"jsonrpc":"2.0","id":1,"method":"ping"}]';

      expect(parseMessage(line)).toStrictEqual({
        kind: 'invalid',
        id: null,
        error: {
          code: RPC_ERRORS.invalidRequest,
          message: 'Batches are not supported.',
        },
      });
    });

    it('refuses a message of another protocol version, keeping its id', () => {
      const line = '{"jsonrpc":"1.0","id":4,"method":"ping"}';

      expect(parseMessage(line)).toStrictEqual({
        kind: 'invalid',
        id: 4,
        error: {
          code: RPC_ERRORS.invalidRequest,
          message: 'Invalid request.',
        },
      });
    });

    it('refuses a null or structured id and a method that is not text', () => {
      const nullId = '{"jsonrpc":"2.0","id":null,"method":"ping"}';
      const objectId = '{"jsonrpc":"2.0","id":{},"method":"ping"}';
      const numberMethod = '{"jsonrpc":"2.0","id":1,"method":5}';

      for (const line of [nullId, objectId, numberMethod]) {
        expect(parseMessage(line)).toMatchObject({
          kind: 'invalid',
          error: { code: RPC_ERRORS.invalidRequest },
        });
      }
    });

    it('refuses a JSON value that is not an object', () => {
      expect(parseMessage('42')).toMatchObject({
        kind: 'invalid',
        id: null,
        error: { code: RPC_ERRORS.invalidRequest },
      });
    });

    it('ignores blank lines and responses to requests it never sent', () => {
      expect(parseMessage('   ')).toStrictEqual({ kind: 'ignored' });
      expect(
        parseMessage('{"jsonrpc":"2.0","id":1,"result":{}}'),
      ).toStrictEqual({ kind: 'ignored' });
    });
  });

  describe('serializing', () => {
    it('writes a result as one JSON-RPC line', () => {
      const line = serializeResult(3, { text: 'a\nb' });

      expect(line).not.toContain('\n');
      expect(JSON.parse(line)).toStrictEqual({
        jsonrpc: '2.0',
        id: 3,
        result: { text: 'a\nb' },
      });
    });

    it('writes an error with a null id when the request had none', () => {
      expect(
        JSON.parse(
          serializeError(null, {
            code: RPC_ERRORS.parse,
            message: 'Parse error.',
          }),
        ),
      ).toStrictEqual({
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error.' },
      });
    });
  });

  describe('negotiateVersion', () => {
    it('keeps a version the server supports', () => {
      expect(negotiateVersion('2025-06-18')).toBe('2025-06-18');
      expect(negotiateVersion('2024-11-05')).toBe('2024-11-05');
    });

    it('offers the latest version for an unknown or missing one', () => {
      expect(negotiateVersion('1999-01-01')).toBe(LATEST_PROTOCOL_VERSION);
      expect(negotiateVersion(undefined)).toBe(LATEST_PROTOCOL_VERSION);
    });
  });

  describe('readClientInfo', () => {
    it('reads the name and version the client announces', () => {
      expect(
        readClientInfo({ clientInfo: { name: 'claude-code', version: '2.1' } }),
      ).toStrictEqual({ name: 'claude-code', version: '2.1' });
    });

    it('reads an empty name when the client says nothing usable', () => {
      expect(readClientInfo(undefined)).toStrictEqual({
        name: '',
        version: null,
      });
      expect(readClientInfo({ clientInfo: { name: 3 } })).toStrictEqual({
        name: '',
        version: null,
      });
    });
  });

  it('describes the server and its tools capability on initialize', () => {
    expect(
      initializeResult({
        version: '2025-06-18',
        serverVersion: '0.4.0',
        instructions: 'Use the tools.',
      }),
    ).toStrictEqual({
      protocolVersion: '2025-06-18',
      capabilities: { tools: { listChanged: false } },
      serverInfo: { name: 'browser-recorder', version: '0.4.0' },
      instructions: 'Use the tools.',
    });
  });

  describe('tool results', () => {
    it('carries structured content and the same JSON as text', () => {
      const result = toolSuccess({ count: 2 });

      expect(result).toStrictEqual({
        content: [{ type: 'text', text: '{"count":2}' }],
        structuredContent: { count: 2 },
        isError: false,
      });
    });

    it('carries a failure as text with the error flag', () => {
      expect(toolFailure('No recording matches "x".')).toStrictEqual({
        content: [{ type: 'text', text: 'No recording matches "x".' }],
        isError: true,
      });
    });
  });
});
