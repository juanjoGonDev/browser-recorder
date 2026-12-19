import { describe, expect, it } from 'vitest';

import type { McpSession } from '../../../src/mcp-server/application/mcp-session.ts';
import type { LineTransport } from '../../../src/mcp-server/application/ports/line-transport.ts';
import { serveMcp } from '../../../src/mcp-server/application/serve-mcp.ts';

interface Deferred {
  readonly promise: Promise<string | null>;
  resolve(value: string | null): void;
}

function deferred(): Deferred {
  let resolve: (value: string | null) => void = () => undefined;
  const promise = new Promise<string | null>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

function transportOf(lines: readonly string[]) {
  const sent: string[] = [];
  let isSendFailing = false;
  const transport: LineTransport = {
    async *lines() {
      for (const line of lines) {
        await Promise.resolve();
        yield line;
      }
    },
    send: (line) => {
      sent.push(line);
      return isSendFailing
        ? Promise.reject(new Error('EPIPE'))
        : Promise.resolve();
    },
    close: () => undefined,
  };
  return {
    transport,
    sent,
    failSends: () => {
      isSendFailing = true;
    },
  };
}

describe('src/mcp-server/application/serve-mcp.ts', () => {
  it('sends the reply of each line and nothing for a line without one', async () => {
    const { transport, sent } = transportOf(['a', 'b', 'c']);
    const session: McpSession = {
      handle: (line) => Promise.resolve(line === 'b' ? null : `reply ${line}`),
      close: () => undefined,
    };

    await serveMcp(transport, session);

    expect(sent).toStrictEqual(['reply a', 'reply c']);
  });

  it('answers a quick request while a slow one still runs', async () => {
    const { transport, sent } = transportOf(['slow', 'ping']);
    const slow = deferred();
    let isClosed = false;
    const session: McpSession = {
      handle: (line) =>
        line === 'slow' ? slow.promise : Promise.resolve('pong'),
      close: () => {
        isClosed = true;
        slow.resolve('slow done');
      },
    };

    await serveMcp(transport, session);

    expect(isClosed).toBe(true);
    expect(sent).toStrictEqual(['pong', 'slow done']);
  });

  it('closes the session when the input ends and waits for what still runs', async () => {
    const { transport, sent } = transportOf(['replay']);
    const replay = deferred();
    const session: McpSession = {
      handle: () => replay.promise,
      close: () => {
        // A cancelled replay still releases its profile before it settles.
        setTimeout(() => {
          replay.resolve(null);
        }, 10);
      },
    };
    let isDone = false;

    const served = serveMcp(transport, session).then(() => {
      isDone = true;
    });
    await new Promise((resolve) => {
      setTimeout(resolve, 1);
    });

    expect(isDone).toBe(false);
    await served;
    expect(sent).toStrictEqual([]);
  });

  it('keeps serving when the client cannot be written to', async () => {
    const { transport, sent, failSends } = transportOf(['a', 'b']);
    failSends();
    const session: McpSession = {
      handle: (line) => Promise.resolve(line),
      close: () => undefined,
    };

    await expect(serveMcp(transport, session)).resolves.toBeUndefined();
    expect(sent).toStrictEqual(['a', 'b']);
  });
});
