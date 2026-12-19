import { mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import {
  resolveProductionPaths,
  serveProductionMcp,
} from '../../../src/composition/create-production-services.ts';
import { createMcpAppServices } from '../../../src/composition/mcp-wiring.ts';
import type { Recording } from '../../../src/shared/domain/recording.ts';
import { bookingRecording } from '../../support/booking-recording.ts';
import type { FixtureServer } from '../../support/fixture-server.ts';
import { startFixtureServer } from '../../support/fixture-server.ts';
import { recordingOf } from '../../support/golden-recordings.ts';
import { removeDirSync } from '../../support/remove-dir.ts';
import { createScratchDir } from '../../support/scratch-root.ts';
import { clickAt, visibleIf } from '../../support/tui-fixtures.ts';
import { NO_EDITS } from '../../support/edit-fakes.ts';

const CLIENT = 'Insight Client';
const TYPED = 'typed-secret@example.test';
const SEEN = 'inspected-page-marker';

interface ToolReply {
  readonly isError: boolean;
  readonly structured: Record<string, unknown>;
  readonly text: string;
}

function rpc(id: number, method: string, params: object): string {
  return `${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`;
}

const HANDSHAKE =
  rpc(0, 'initialize', {
    protocolVersion: '2025-11-25',
    capabilities: {},
    clientInfo: { name: CLIENT, version: '1.0.0' },
  }) +
  `${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`;

describe('inspect_page over the production wiring (headless, isolated app data)', () => {
  let server: FixtureServer;
  let scratch = '';
  let paths: Parameters<typeof serveProductionMcp>[0]['paths'];

  function seed(recording: Recording): void {
    const folder = path.join(paths.recordingsRoot, recording.slug);
    mkdirSync(folder, { recursive: true });
    writeFileSync(
      path.join(folder, 'recording.json'),
      JSON.stringify(recording),
    );
  }

  /** The server stays up until the reply arrives: closing stdin cancels a call. */
  async function callTool(name: string, args: object): Promise<ToolReply> {
    const input = new PassThrough();
    const output = new PassThrough();
    let received = '';
    output.on('data', (chunk: Buffer) => {
      received += chunk.toString('utf8');
    });
    const exit = serveProductionMcp(
      { paths, isHeadless: true },
      {
        serverVersion: '0.0.0',
        input,
        output,
        signals: { listen: () => () => undefined },
      },
    );
    input.write(HANDSHAKE + rpc(1, 'tools/call', { name, arguments: args }));
    await vi.waitFor(
      () => {
        expect(received).toContain('"id":1');
      },
      { timeout: 60_000 },
    );
    input.end();
    await exit;
    const line = received.split('\n').find((entry) => entry.includes('"id":1'));
    const reply = JSON.parse(line ?? '{}') as {
      result: {
        isError: boolean;
        structuredContent: Record<string, unknown>;
        content: { text: string }[];
      };
    };
    return {
      isError: reply.result.isError,
      structured: reply.result.structuredContent,
      text: reply.result.content[0]?.text ?? '',
    };
  }

  beforeAll(async () => {
    server = await startFixtureServer();
    scratch = createScratchDir('mcp-inspect-');
    paths = {
      ...resolveProductionPaths(import.meta.url),
      recordingsRoot: path.join(scratch, 'recordings'),
      appDataRoot: path.join(scratch, 'app-data'),
    };
    seed({
      ...bookingRecording({
        url: server.urlFor(
          'booking-calendar.html?open=2026-12-15,2026-12-16,2026-12-17',
        ),
      }),
      slug: 'booking',
      name: 'Booking',
    });
    seed(
      recordingOf(
        [
          {
            kind: 'goto',
            offsetMs: 0,
            pageId: 'page1',
            url: server.urlFor('form.html'),
          },
          {
            kind: 'fill',
            offsetMs: 100,
            pageId: 'page1',
            target: {
              locator: { kind: 'label', text: 'Username' },
              nth: null,
              framePath: [],
              description: 'Username',
            },
            value: TYPED,
            isSensitive: false,
          },
          clickAt(200, SEEN),
        ],
        { slug: 'login', name: 'Login' },
      ),
    );
    seed(
      recordingOf(
        [
          {
            kind: 'goto',
            offsetMs: 0,
            pageId: 'page1',
            url: server.urlFor('form.html'),
          },
          visibleIf(100, [clickAt(200, 'Accept')]),
        ],
        { slug: 'branch', name: 'Branch' },
      ),
    );
    await grantEverything();
  });

  async function grantEverything(): Promise<void> {
    const input = new PassThrough();
    const exit = serveProductionMcp(
      { paths, isHeadless: true },
      {
        serverVersion: '0.0.0',
        input,
        output: new PassThrough(),
        signals: { listen: () => () => undefined },
      },
    );
    input.end(HANDSHAKE);
    await exit;
    const screen = createMcpAppServices({
      appDataRoot: paths.appDataRoot,
      connect: { platform: process.platform, nodePath: 'node', entryPath: 'x' },
      edits: NO_EDITS,
    });
    for (const permission of ['read', 'replay', 'edit'] as const) {
      await screen.toggleGrant(CLIENT.toLowerCase(), permission);
    }
  }

  afterAll(async () => {
    await server.close();
    removeDirSync(scratch);
  });

  it('groups the free slots of the booking page and suggests a locator', async () => {
    const reply = await callTool('inspect_page', {
      recording: 'booking',
      stopBefore: 2,
    });

    expect(reply.isError).toBe(false);
    expect(reply.structured).toMatchObject({ isReached: true, step: 2 });
    const groups = reply.structured['groups'] as {
      selector: string;
      count: number;
    }[];
    expect(groups).toContainEqual(
      expect.objectContaining({ selector: 'button.slot', count: 3 }),
    );
  });

  it('never shows the e-mail the steps before it typed', async () => {
    const reply = await callTool('inspect_page', {
      recording: 'login',
      stopBefore: 2,
    });

    expect(reply.structured).toMatchObject({ isReached: true });
    expect(reply.text).not.toContain(TYPED);
    expect(JSON.stringify(reply.structured)).not.toContain(TYPED);
  });

  it('says a step inside a branch the run did not take was skipped', async () => {
    const reply = await callTool('inspect_page', {
      recording: 'branch',
      stopBefore: 2,
      scope: { kind: 'css', selector: 'form' },
    });

    expect(reply.isError).toBe(false);
    expect(reply.structured).toMatchObject({
      isReached: false,
      reason: 'skipped',
      step: 2,
    });
  });

  it('leaves no script and no run behind', () => {
    const folder = path.join(paths.recordingsRoot, 'booking');

    expect(
      readdirSync(folder).filter((name) => name.startsWith('inspect-')),
    ).toStrictEqual([]);
    expect(readdirSync(folder)).not.toContain('runs');
  });
});
